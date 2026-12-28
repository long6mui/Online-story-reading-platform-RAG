const routes = {
    home: '/',
    story: '/story/:id',
    chapter: '/story/:storyId/chapter/:chapterNum',
    login: '/login',
    register: '/register',
    history: '/history',
    favorites: '/favorites',
    settings: '/settings',
    changePassword: '/change-password',
    adminData: '/admin/data',
    adminComments: '/admin/comments',
    profile: '/profile',
    search: '/search',
    category: '/category/:category',
    categoryAll: '/category',
    adminStories: '/admin/stories',
    adminAddChapter: '/admin/add-chapter/:storyId',
    adminEditStory: '/admin/edit-story/:storyId',
    adminEditChapter: '/admin/edit-chapter/:storyId/:chapternum',
    adminEpubImport: '/admin/import-epub',
};

export default routes;
