import * as request from '~/utils/request';

export const getCategories = async () => request.get('/categories');
