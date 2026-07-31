import { useState, useEffect } from 'react'
import Auth from './Auth'
import Dashboard from './Dashboard'
import './index.css'

const SESSION_TOKEN = 'gov_session_token'
const SESSION_EMAIL = 'gov_session_email'

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(SESSION_TOKEN))
  const [email, setEmail] = useState<string>(() => localStorage.getItem(SESSION_EMAIL) || '')

  const handleLogin = (t: string, e: string) => {
    localStorage.setItem(SESSION_TOKEN, t)
    localStorage.setItem(SESSION_EMAIL, e)
    setToken(t)
    setEmail(e)
  }

  const handleLogout = () => {
    localStorage.removeItem(SESSION_TOKEN)
    localStorage.removeItem(SESSION_EMAIL)
    setToken(null)
    setEmail('')
  }

  if (!token) return <Auth onLogin={handleLogin} />
  return <Dashboard token={token} email={email} onLogout={handleLogout} />
}
