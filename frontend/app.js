// Global State
const state = {
    token: localStorage.getItem("gov_session_token"),
    email: localStorage.getItem("gov_session_email"),
    activeProject: "",
    allProjects: [],
    keys: [],
    logs: [],
    analytics: null
};

// UI Elements
const els = {
    authContainer: document.getElementById("auth-container"),
    dashboardContainer: document.getElementById("dashboard-container"),
    loginForm: document.getElementById("login-form"),
    registerForm: document.getElementById("register-form"),
    showRegister: document.getElementById("show-register"),
    showLogin: document.getElementById("show-login"),
    logoutBtn: document.getElementById("logout-btn"),
    userEmailDisplay: document.getElementById("user-email-display"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    projectFilterSelect: document.getElementById("project-filter-select"),
    refreshDashboardBtn: document.getElementById("refresh-dashboard-btn"),
    
    // Tabs
    navItems: document.querySelectorAll(".nav-item"),
    tabPanes: document.querySelectorAll(".tab-pane"),
    
    // Metrics
    metricToolCalls: document.getElementById("metric-tool-calls"),
    metricRiskChecks: document.getElementById("metric-risk-checks"),
    metricBlockedRate: document.getElementById("metric-blocked-rate"),
    metricAvgLatency: document.getElementById("metric-avg-latency"),
    
    // Charts & Tables
    topToolsChart: document.getElementById("top-tools-chart"),
    riskCategoryChart: document.getElementById("risk-category-chart"),
    recentLogsTable: document.querySelector("#recent-logs-table tbody"),
    explorerLogsTbody: document.getElementById("explorer-logs-tbody"),
    viewAllLogsLink: document.getElementById("view-all-logs-link"),
    
    // Logs Filtering
    logsSearchInput: document.getElementById("logs-search-input"),
    logsCategorySelect: document.getElementById("logs-category-select"),
    logsDecisionSelect: document.getElementById("logs-decision-select"),
    
    // API Keys
    keyGeneratorForm: document.getElementById("key-generator-form"),
    newKeyName: document.getElementById("new-key-name"),
    keyRevealContainer: document.getElementById("key-reveal-container"),
    rawKeyDisplay: document.getElementById("raw-key-display"),
    copyRawKeyBtn: document.getElementById("copy-raw-key-btn"),
    apiKeysTable: document.querySelector("#api-keys-table tbody")
};

// Toast Helper
function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    
    let iconClass = "fa-info-circle";
    if (type === "success") iconClass = "fa-check-circle";
    if (type === "error") iconClass = "fa-circle-xmark";
    if (type === "warning") iconClass = "fa-exclamation-triangle";
    
    toast.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${message}</span>`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = "slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards";
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// Request Helper
async function apiRequest(endpoint, options = {}) {
    const apiBaseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = `${apiBaseUrl}${cleanEndpoint}`;
    
    // Setup headers
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };
    if (state.token) {
        headers["Authorization"] = `Bearer ${state.token}`;
    }
    
    try {
        const response = await fetch(url, { ...options, headers });
        const data = await response.json();
        
        if (!response.ok) {
            if (response.status === 401 && state.token) {
                // Token expired or invalid, force logout
                logout();
                showToast("Session expired. Please log in again.", "warning");
                return null;
            }
            throw new Error(data.detail || "Request failed");
        }
        return data;
    } catch (err) {
        showToast(err.message, "error");
        console.error("API error:", err);
        throw err;
    }
}

// Auth Toggle Forms
els.showRegister.addEventListener("click", (e) => {
    e.preventDefault();
    els.loginForm.classList.add("hidden");
    els.registerForm.classList.remove("hidden");
});

els.showLogin.addEventListener("click", (e) => {
    e.preventDefault();
    els.registerForm.classList.add("hidden");
    els.loginForm.classList.remove("hidden");
});

// Register Submit
els.registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("register-email").value;
    const password = document.getElementById("register-password").value;
    
    if (password.length < 6) {
        showToast("Password must be at least 6 characters.", "warning");
        return;
    }
    
    try {
        await apiRequest("/api/v1/register", {
            method: "POST",
            body: JSON.stringify({ email, password })
        });
        showToast("Admin account registered successfully! Please log in.", "success");
        els.registerForm.reset();
        els.showLogin.click();
    } catch (err) {
        // Handled by request helper
    }
});

// Login Submit
els.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email").value;
    const password = document.getElementById("login-password").value;
    
    try {
        const data = await apiRequest("/api/v1/login", {
            method: "POST",
            body: JSON.stringify({ email, password })
        });
        
        if (data && data.access_token) {
            state.token = data.access_token;
            state.email = email;
            localStorage.setItem("gov_session_token", data.access_token);
            localStorage.setItem("gov_session_email", email);
            showToast("Welcome back!", "success");
            els.loginForm.reset();
            initializeDashboard();
        }
    } catch (err) {
        // Handled by request helper
    }
});

// Logout
function logout() {
    state.token = null;
    state.email = null;
    localStorage.removeItem("gov_session_token");
    localStorage.removeItem("gov_session_email");
    
    els.dashboardContainer.classList.add("hidden");
    els.authContainer.classList.remove("hidden");
}
els.logoutBtn.addEventListener("click", logout);

// Sidebar Navigation Tabs
els.navItems.forEach(item => {
    item.addEventListener("click", (e) => {
        e.preventDefault();
        const tabName = item.getAttribute("data-tab");
        
        els.navItems.forEach(i => i.classList.remove("active"));
        item.classList.add("active");
        
        els.tabPanes.forEach(pane => {
            if (pane.id === `tab-${tabName}`) {
                pane.classList.remove("hidden");
            } else {
                pane.classList.add("hidden");
            }
        });
        
        // Update header texts based on active tab
        if (tabName === "overview") {
            els.pageTitle.textContent = "Security Overview";
            els.pageSubtitle.textContent = "Real-time AI Agent tool interceptor & risk metrics";
        } else if (tabName === "logs") {
            els.pageTitle.textContent = "Logs Explorer";
            els.pageSubtitle.textContent = "Browse and query raw agent execution records";
        } else if (tabName === "keys") {
            els.pageTitle.textContent = "API Keys Management";
            els.pageSubtitle.textContent = "Provision and rotate local gateway verification tokens";
        } else if (tabName === "docs") {
            els.pageTitle.textContent = "Documentation";
            els.pageSubtitle.textContent = "Developer integration guides and API specs";
        }
    });
});

// Switch to tab helper
function switchToTab(tabName) {
    const targetItem = document.querySelector(`.nav-item[data-tab="${tabName}"]`);
    if (targetItem) targetItem.click();
}
els.viewAllLogsLink.addEventListener("click", (e) => {
    e.preventDefault();
    switchToTab("logs");
});

// Refresh Dashboard Stats
els.refreshDashboardBtn.addEventListener("click", () => {
    loadDashboardData();
    showToast("Dashboard data reloaded.", "success");
});

els.projectFilterSelect.addEventListener("change", (e) => {
    state.activeProject = e.target.value;
    loadDashboardData();
});

// API Keys: Generate Form
els.keyGeneratorForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = els.newKeyName.value;
    
    try {
        const data = await apiRequest("/api/v1/api-keys", {
            method: "POST",
            body: JSON.stringify({ name })
        });
        
        if (data && data.api_key) {
            showToast("API Key created successfully!", "success");
            els.newKeyName.value = "";
            
            // Show raw key for copy
            els.rawKeyDisplay.textContent = data.api_key;
            els.keyRevealContainer.classList.remove("hidden");
            
            // Reload keys list
            loadAPIKeys();
        }
    } catch (err) {
        // Handled by request helper
    }
});

// Copy Key helper
els.copyRawKeyBtn.addEventListener("click", () => {
    navigator.clipboard.writeText(els.rawKeyDisplay.textContent);
    showToast("API Key copied to clipboard!", "success");
    
    const icon = els.copyRawKeyBtn.querySelector("i");
    icon.className = "fa-solid fa-check text-success";
    setTimeout(() => {
        icon.className = "fa-regular fa-copy";
    }, 2000);
});

// Load API Keys list
async function loadAPIKeys() {
    try {
        const keys = await apiRequest("/api/v1/api-keys");
        if (keys) {
            state.keys = keys;
            renderAPIKeys();
        }
    } catch (err) {
        // Handled
    }
}

function renderAPIKeys() {
    els.apiKeysTable.innerHTML = "";
    if (state.keys.length === 0) {
        els.apiKeysTable.innerHTML = `<tr><td colspan="4" class="text-muted" style="text-align: center;">No active API keys found. Please generate one.</td></tr>`;
        return;
    }
    
    state.keys.forEach(key => {
        const date = new Date(key.created_at).toLocaleString();
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${key.name}</td>
            <td><code>${key.key_preview}</code></td>
            <td>${date}</td>
            <td><span class="text-muted"><i class="fa-solid fa-circle-check text-success"></i> Active</span></td>
        `;
        els.apiKeysTable.appendChild(tr);
    });
}

// Load Dashboard Analytics & Logs
async function loadDashboardData() {
    let url = "/api/v1/analyse-logs";
    let logsUrl = "/api/v1/logs?limit=100";
    
    if (state.activeProject) {
        url += `?project_name=${encodeURIComponent(state.activeProject)}`;
        logsUrl += `&project_name=${encodeURIComponent(state.activeProject)}`;
    }
    
    try {
        const [analytics, logsData] = await Promise.all([
            apiRequest(url),
            apiRequest(logsUrl)
        ]);
        
        if (analytics) {
            state.analytics = analytics;
            updateMetrics();
            renderCharts();
        }
        
        if (logsData) {
            state.logs = logsData.tool_calls || [];
            renderLogsTables();
        }
    } catch (err) {
        // Handled
    }
}

// Update the Top 4 Metrics Cards
function updateMetrics() {
    if (!state.analytics) return;
    
    const m = state.analytics.metrics;
    els.metricToolCalls.textContent = m.total_tool_calls.toLocaleString();
    els.metricRiskChecks.textContent = m.total_risk_checks.toLocaleString();
    els.metricBlockedRate.textContent = `${m.blocked_rate.toFixed(2)}%`;
    els.metricAvgLatency.textContent = `${m.avg_latency_ms.toFixed(0)} ms`;
    
    // Update active projects dropdown selection list
    if (state.analytics.projects) {
        const prevValue = els.projectFilterSelect.value;
        els.projectFilterSelect.innerHTML = `<option value="">All Projects</option>`;
        state.analytics.projects.forEach(p => {
            const opt = document.createElement("option");
            opt.value = p;
            opt.textContent = p;
            els.projectFilterSelect.appendChild(opt);
        });
        els.projectFilterSelect.value = prevValue;
    }
}

// Render dynamic custom SVG charts
function renderCharts() {
    if (!state.analytics) return;
    
    // 1. Top Tools Usage Chart
    els.topToolsChart.innerHTML = "";
    const topTools = state.analytics.top_tools || [];
    
    if (topTools.length === 0) {
        els.topToolsChart.innerHTML = `<p class="text-muted" style="text-align: center; margin-top: 40px;">No tools logged yet.</p>`;
    } else {
        // Find max count to scale widths
        const maxCount = Math.max(...topTools.map(t => Object.values(t)[0]));
        
        topTools.forEach(item => {
            const toolName = Object.keys(item)[0];
            const count = Object.values(item)[0];
            const pct = maxCount > 0 ? (count / maxCount) * 100 : 0;
            
            const row = document.createElement("div");
            row.className = "chart-bar-row";
            row.innerHTML = `
                <div class="chart-bar-label">
                    <span>${toolName}</span>
                    <span>${count} calls</span>
                </div>
                <div class="chart-bar-container">
                    <div class="chart-bar-fill" style="width: 0%"></div>
                </div>
            `;
            els.topToolsChart.appendChild(row);
            
            // Trigger animation on next frame
            setTimeout(() => {
                row.querySelector(".chart-bar-fill").style.width = `${pct}%`;
            }, 50);
        });
    }
    
    // 2. Risk Classification Donut Chart (SVG)
    els.riskCategoryChart.innerHTML = "";
    const dist = state.analytics.risk_distribution || {};
    const categories = ["safe", "low", "medium", "high"];
    const colors = {
        safe: "#38b000",
        low: "#0096ff",
        medium: "#ffb703",
        high: "#d90429"
    };
    
    let totalChecks = 0;
    categories.forEach(c => { totalChecks += (dist[c] || 0); });
    
    if (totalChecks === 0) {
        els.riskCategoryChart.innerHTML = `<p class="text-muted" style="text-align: center; margin-top: 40px;">No risk checks recorded yet.</p>`;
        return;
    }
    
    // Create donut chart layout
    const wrapper = document.createElement("div");
    wrapper.className = "chart-donut-wrapper";
    
    // Draw SVG circle segments
    let svgContent = `<svg width="150" height="150" viewBox="0 0 42 42" class="donut-svg">
        <circle class="donut-hole" cx="21" cy="21" r="15.915" fill="transparent"></circle>
        <circle class="donut-ring" cx="21" cy="21" r="15.915" fill="transparent" stroke="rgba(255,255,255,0.05)" stroke-width="4.5"></circle>
    `;
    
    let currentOffset = 100; // start offset 100% (top)
    categories.forEach(c => {
        const count = dist[c] || 0;
        if (count === 0) return;
        const pct = (count / totalChecks) * 100;
        
        // stroke-dasharray="percentage gap"
        // stroke-dashoffset="currentOffset"
        svgContent += `
            <circle class="donut-segment" cx="21" cy="21" r="15.915" fill="transparent" 
                    stroke="${colors[c]}" stroke-width="4.5" 
                    stroke-dasharray="${pct} ${100 - pct}" 
                    stroke-dashoffset="${currentOffset}"
                    title="${c}: ${count} (${pct.toFixed(0)}%)">
            </circle>
        `;
        currentOffset -= pct;
    });
    
    svgContent += `
        <g class="chart-text">
            <text x="50%" y="46%" class="donut-number" font-size="6" font-weight="700" fill="white" text-anchor="middle">${totalChecks}</text>
            <text x="50%" y="62%" class="donut-label" font-size="3" fill="#aea7a5" text-anchor="middle">Checks</text>
        </g>
    </svg>`;
    
    const svgContainer = document.createElement("div");
    svgContainer.innerHTML = svgContent;
    wrapper.appendChild(svgContainer);
    
    // Draw legends
    const legend = document.createElement("div");
    legend.className = "chart-legend";
    categories.forEach(c => {
        const count = dist[c] || 0;
        const pct = totalChecks > 0 ? (count / totalChecks) * 100 : 0;
        
        const legendItem = document.createElement("div");
        legendItem.className = "legend-item";
        legendItem.innerHTML = `
            <div class="legend-color" style="background: ${colors[c]}"></div>
            <span>${c.toUpperCase()}: ${count} (${pct.toFixed(0)}%)</span>
        `;
        legend.appendChild(legendItem);
    });
    
    wrapper.appendChild(legend);
    els.riskCategoryChart.appendChild(wrapper);
}

// Render dynamic log rows
function renderLogsTables() {
    // 1. Overview recent logs (max 5)
    els.recentLogsTable.innerHTML = "";
    const recent = state.logs.slice(0, 5);
    
    if (recent.length === 0) {
        els.recentLogsTable.innerHTML = `<tr><td colspan="7" class="text-muted" style="text-align: center;">No tool logs received yet.</td></tr>`;
    } else {
        recent.forEach(log => {
            const date = new Date(log.timestamp).toLocaleTimeString();
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td>${date}</td>
                <td><code>${log.project_name}</code></td>
                <td>${log.agent_name}</td>
                <td><code class="orange-accent">${log.tool_name}</code></td>
                <td><span class="badge badge-${log.risk_category}">${log.risk_category}</span></td>
                <td>${log.risk_score.toFixed(2)}</td>
                <td><span class="badge badge-${log.governance_decision}">${log.governance_decision}</span></td>
            `;
            els.recentLogsTable.appendChild(tr);
        });
    }
    
    // 2. Full logs list rendering with filters
    applyLogsFilter();
}

// Expandable Detail Row implementation
function toggleDetailRow(rowId, logData) {
    const row = document.getElementById(rowId);
    const nextRow = row.nextElementSibling;
    const btn = row.querySelector(".expand-btn i");
    
    if (nextRow && nextRow.classList.contains("detail-row")) {
        // Collapse
        nextRow.remove();
        btn.className = "fa-solid fa-chevron-down";
    } else {
        // Expand
        const detailTr = document.createElement("tr");
        detailTr.className = "detail-row";
        
        const argsStr = JSON.stringify(logData.arguments, null, 2);
        let outputStr = logData.output || "";
        if (logData.error) {
            outputStr = `Error: ${logData.error}`;
        }
        
        detailTr.innerHTML = `
            <td colspan="8">
                <div class="detail-container">
                    <div class="detail-panel">
                        <h4>Parameters / Arguments</h4>
                        <pre>${escapeHtml(argsStr)}</pre>
                    </div>
                    <div class="detail-panel">
                        <h4>Execution Response / Errors</h4>
                        <pre class="${logData.error ? 'text-danger' : ''}">${escapeHtml(outputStr)}</pre>
                    </div>
                </div>
            </td>
        `;
        row.after(detailTr);
        btn.className = "fa-solid fa-chevron-up";
    }
}

// Escape HTML utility helper
function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Local Logs Table Filtering & Rendering
function applyLogsFilter() {
    const searchVal = els.logsSearchInput.value.toLowerCase();
    const categoryVal = els.logsCategorySelect.value;
    const decisionVal = els.logsDecisionSelect.value;
    
    els.explorerLogsTbody.innerHTML = "";
    
    const filtered = state.logs.filter(log => {
        const matchesSearch = log.tool_name.toLowerCase().includes(searchVal) || 
                              (log.session_id && log.session_id.toLowerCase().includes(searchVal));
        const matchesCategory = !categoryVal || log.risk_category === categoryVal;
        const matchesDecision = !decisionVal || log.governance_decision === decisionVal;
        
        return matchesSearch && matchesCategory && matchesDecision;
    });
    
    if (filtered.length === 0) {
        els.explorerLogsTbody.innerHTML = `<tr><td colspan="8" class="text-muted" style="text-align: center;">No matching logs found.</td></tr>`;
        return;
    }
    
    filtered.forEach((log, index) => {
        const date = new Date(log.timestamp).toLocaleString();
        const rowId = `explorer-log-row-${index}`;
        const tr = document.createElement("tr");
        tr.id = rowId;
        tr.innerHTML = `
            <td><button class="expand-btn"><i class="fa-solid fa-chevron-down"></i></button></td>
            <td>${date}</td>
            <td><code>${log.project_name}</code></td>
            <td>${log.agent_name}</td>
            <td><code class="orange-accent">${log.tool_name}</code></td>
            <td><span class="badge badge-${log.risk_category}">${log.risk_category}</span></td>
            <td>${log.risk_score.toFixed(2)}</td>
            <td><span class="badge badge-${log.governance_decision}">${log.governance_decision}</span></td>
        `;
        
        // Add click listener to expansion row button
        tr.querySelector(".expand-btn").addEventListener("click", () => {
            toggleDetailRow(rowId, log);
        });
        
        els.explorerLogsTbody.appendChild(tr);
    });
}

// Add event listeners to logs explorer filtering components
els.logsSearchInput.addEventListener("input", applyLogsFilter);
els.logsCategorySelect.addEventListener("change", applyLogsFilter);
els.logsDecisionSelect.addEventListener("change", applyLogsFilter);

// Initialize Dashboard Panel Views
function initializeDashboard() {
    els.authContainer.classList.add("hidden");
    els.dashboardContainer.classList.remove("hidden");
    els.userEmailDisplay.textContent = state.email;
    els.keyRevealContainer.classList.add("hidden");
    
    // Switch to Overview Tab by default
    switchToTab("overview");
    
    // Load fresh data
    loadAPIKeys();
    loadDashboardData();
}

// Main Boot hook
window.addEventListener("DOMContentLoaded", () => {
    if (state.token) {
        initializeDashboard();
    } else {
        logout();
    }
});
