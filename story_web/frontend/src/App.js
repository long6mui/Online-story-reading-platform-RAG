import { Fragment } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { publicRoutes } from '~/routes';
import DefaultLayout from '~/layouts';
import ProtectedRoute from '~/routes/ProtectedRoute';
import './App.scss';
function App() {
    return (
        <Router>
            <div className="App">
                <Routes>
                    {publicRoutes.map((route, index) => {
                        const Page = route.component;
                        let Layout = DefaultLayout;

                        if (route.layout) {
                            Layout = route.layout;
                        } else if (route.layout === null) {
                            Layout = Fragment;
                        }

                        const content = (
                            <Layout>
                                <Page />
                            </Layout>
                        );

                        return (
                            <Route
                                key={index}
                                path={route.path}
                                element={route.requireAuth
                                    ? <ProtectedRoute roles={route.roles} allowPasswordChange={route.allowPasswordChange}>{content}</ProtectedRoute>
                                    : content}
                            />
                        );
                    })}
                </Routes>
            </div>
        </Router>
    );
}

export default App;
