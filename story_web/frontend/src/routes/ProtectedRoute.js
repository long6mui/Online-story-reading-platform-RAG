import { useContext } from 'react';
import { Navigate } from 'react-router-dom';
import { AuthContext } from '~/utils/AuthContext';

function ProtectedRoute({ children, roles, allowPasswordChange }) {
    const { isLoggedIn, userRole, user } = useContext(AuthContext);
    if (!isLoggedIn) return <Navigate to="/login" replace />;
    if (user?.mustChangePassword && !allowPasswordChange) return <Navigate to="/change-password" replace />;
    if (!user?.mustChangePassword && allowPasswordChange === true && window.location.pathname === '/change-password') {
        return children;
    }
    if (roles && !roles.includes(userRole)) return <Navigate to="/" replace />;
    return children;
}

export default ProtectedRoute;
