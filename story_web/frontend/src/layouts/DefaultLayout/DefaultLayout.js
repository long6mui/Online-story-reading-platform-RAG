import Header from '../components/Header';
import Footer from '../components/Footer';
import './DefaultLayout.module.scss';
import { useState, useEffect } from "react"
import AiChatWidget from '~/components/AiChatWidget';
import { useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '~/utils/AuthContext';
function DefaultLayout({ children }) {
    const [theme, setTheme] = useState(localStorage.getItem("theme") || "light");
    const { sessionMessage, clearSessionMessage } = useContext(AuthContext);
    const navigate = useNavigate();

    useEffect(() => {
        document.body.className = theme + "-theme";
        localStorage.setItem("theme", theme);
    }, [theme]);
    useEffect(() => {
        if (sessionMessage) navigate('/login');
    }, [navigate, sessionMessage]);
    return ( 
        <div>
            {sessionMessage && (
                <div className="session-expired-notice">
                    <span>{sessionMessage}</span>
                    <Link to="/login" onClick={clearSessionMessage}>Đăng nhập</Link>
                    <button type="button" onClick={clearSessionMessage}>×</button>
                </div>
            )}
            <Header setTheme={setTheme} />
            <div>
                {children}
            </div>
            <Footer />
            <AiChatWidget />
        </div>
    );
}

export default DefaultLayout;
