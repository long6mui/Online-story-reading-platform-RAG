import config from "~/config";
import Home from "~/pages/Home";
import Story from "~/pages/Story";
import Chapter from "~/pages/Chapter";
import Login from "~/pages/Login";
import Register from "~/pages/Register";
import Category from "~/pages/Category";
import StoryShow from "~/pages/Admin/StoryShow";
import AddChapter from "~/pages/Admin/AddChapter";
import EditChapter from "~/pages/Admin/EditChapter";
import EditStory from "~/pages/Admin/EditStory";
import HistoryPage from "~/pages/History";
import SettingsPage from "~/pages/Settings";
import DataPage from "~/pages/Admin/Data";
import SearchPage from "~/pages/Search";
import FavoritesPage from "~/pages/Favorites";
import ChangePasswordPage from "~/pages/ChangePassword";
import CommentsPage from "~/pages/Admin/Comments";
import EpubImportPage from "~/pages/Admin/EpubImport";

const publicRoutes = [
    { path: config.routes.home, component: Home },
    { path: config.routes.story, component: Story },
    { path: config.routes.chapter, component: Chapter },
    { path: config.routes.login, component: Login },    
    { path: config.routes.register, component: Register },
    { path: config.routes.category, component: Category },
    { path: config.routes.categoryAll, component: Category },
    { path: config.routes.adminStories, component: StoryShow, requireAuth: true, roles: ['admin', 'author'] },
    { path: config.routes.adminAddChapter, component: AddChapter, requireAuth: true, roles: ['admin', 'author'] },
    { path: config.routes.adminEditStory, component: EditStory, requireAuth: true, roles: ['admin', 'author'] },
    { path: config.routes.adminEditChapter, component: EditChapter, requireAuth: true, roles: ['admin', 'author'] },
    { path: config.routes.history, component: HistoryPage, requireAuth: true },
    { path: config.routes.favorites, component: FavoritesPage, requireAuth: true },
    { path: config.routes.settings, component: SettingsPage, requireAuth: true },
    { path: config.routes.changePassword, component: ChangePasswordPage, requireAuth: true, allowPasswordChange: true },
    { path: config.routes.adminData, component: DataPage, requireAuth: true, roles: ['admin'] },
    { path: config.routes.adminComments, component: CommentsPage, requireAuth: true, roles: ['admin'] },
    { path: config.routes.adminEpubImport, component: EpubImportPage, requireAuth: true, roles: ['admin', 'author'] },
    { path: config.routes.search, component: SearchPage },
]

const privateRoutes = [

]

export { publicRoutes, privateRoutes }
