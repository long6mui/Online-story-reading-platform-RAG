import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HomePage from './pages/Home/HomePage';
import StoryComments from './pages/Story/StoryComments';
import ProtectedRoute from './routes/ProtectedRoute';
import { AuthContext } from './utils/AuthContext';
import request from './utils/request';
import * as storyService from './services/storyService';
import * as aiService from './services/aiService';
import AiChatWidget from './components/AiChatWidget';
import StoryActions from './pages/Story/StoryActions';

jest.mock('./utils/request', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn(), put: jest.fn() },
}));
jest.mock('./services/storyService', () => ({ getAllStories: jest.fn(), getRankings: jest.fn() }));
jest.mock('./services/aiService', () => ({
  listSessions: jest.fn(),
  createSession: jest.fn(),
  getMessages: jest.fn(),
  deleteSession: jest.fn(),
  streamMessage: jest.fn(),
  warmup: jest.fn(),
  cancelMessage: jest.fn(),
  createRequestId: jest.fn(() => 'request-test-1234'),
}));
jest.mock('react-router-dom', () => {
  const React = require('react');
  return {
    Link: ({ children, to }) => React.createElement('a', { href: typeof to === 'string' ? to : to?.pathname }, children),
    Navigate: ({ to }) => React.createElement('div', null, `Navigate ${to}`),
    useLocation: () => ({ pathname: '/' }),
  };
}, { virtual: true });

beforeEach(() => {
  jest.clearAllMocks();
  aiService.warmup.mockResolvedValue({ ready: true });
});

test('home requests hot, updated, rated and completed story lists', async () => {
  storyService.getAllStories.mockResolvedValue({ items: [] });
  storyService.getRankings.mockResolvedValue({});
  render(<HomePage />);
  await waitFor(() => expect(storyService.getAllStories).toHaveBeenCalledTimes(4));
  expect(storyService.getAllStories).toHaveBeenCalledWith({ sort: 'hot', limit: 10 });
  expect(storyService.getAllStories).toHaveBeenCalledWith({ sort: 'updated', limit: 18 });
  expect(storyService.getAllStories).toHaveBeenCalledWith({ sort: 'rating', limit: 10 });
  expect(storyService.getAllStories).toHaveBeenCalledWith({ status: 'Hoàn thành', sort: 'updated', limit: 10 });
  expect(storyService.getRankings).toHaveBeenCalledWith(10);
});

test('home shows a connection error and can retry', async () => {
  storyService.getAllStories
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ items: [] });
  storyService.getRankings.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
  render(<HomePage />);
  expect(await screen.findByText(/Không thể kết nối backend\/database/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(storyService.getAllStories).toHaveBeenCalledTimes(8));
});

test('posting and deleting a comment updates the list without reload', async () => {
  const comment = { id: 1, user_id: 7, content: 'Bình luận mới', created_at: new Date().toISOString(), user: { username: 'User' } };
  request.get.mockResolvedValue({ data: { items: [], pagination: { totalPages: 1 } } });
  request.post.mockResolvedValue({ data: comment });
  request.delete.mockResolvedValue({ data: { message: 'ok' } });
  window.confirm = jest.fn(() => true);

  render(
    <AuthContext.Provider value={{ isLoggedIn: true, user: { id: 7 }, userRole: 'user' }}>
      <StoryComments storyId="1" />
    </AuthContext.Provider>,
  );
  await screen.findByText('Chưa có bình luận nào.');
  fireEvent.change(screen.getByPlaceholderText('Viết bình luận...'), { target: { value: 'Bình luận mới' } });
  fireEvent.submit(screen.getByText('Đăng bình luận').closest('form'));
  await waitFor(() => expect(request.post).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole('button', { name: 'Xóa' }));
  await waitFor(() => expect(screen.queryByText('Bình luận mới')).not.toBeInTheDocument());
});

test('temporary-password user is redirected to password change page', () => {
  render(
    <AuthContext.Provider value={{ isLoggedIn: true, user: { mustChangePassword: true }, userRole: 'user' }}>
      <ProtectedRoute><div>Private</div></ProtectedRoute>
    </AuthContext.Provider>,
  );
  expect(screen.getByText('Navigate /change-password')).toBeInTheDocument();
});

test('signed-in user can open the AI story assistant', async () => {
  aiService.listSessions.mockResolvedValue([]);
  render(
    <AuthContext.Provider value={{ isLoggedIn: true, user: { id: 7 }, userRole: 'user' }}>
      <AiChatWidget />
    </AuthContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Mở trợ lý Mê Truyện Chữ' }));
  expect(await screen.findByText('Trợ lý Mê Truyện Chữ')).toBeInTheDocument();
  expect(screen.getByText('Gợi ý truyện tiên hiệp đã hoàn thành')).toBeInTheDocument();
  await waitFor(() => expect(aiService.warmup).toHaveBeenCalledTimes(1));
});

test('story actions expose first chapter, optional continuation and contents control', () => {
  const onOpenContents = jest.fn();
  const { rerender } = render(
    <StoryActions storyId="5" firstChapter={{ chapternum: 1 }} continueItem={null} onOpenContents={onOpenContents} />,
  );
  expect(screen.getByRole('link', { name: /Đọc truyện/ })).toHaveAttribute('href', '/story/5/chapter/1');
  expect(screen.queryByRole('link', { name: /Đọc tiếp/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Mục lục/ }));
  expect(onOpenContents).toHaveBeenCalledTimes(1);

  rerender(
    <StoryActions storyId="5" firstChapter={{ chapternum: 1 }} continueItem={{ chapternum: 8 }} onOpenContents={onOpenContents} />,
  );
  expect(screen.getByRole('link', { name: /Đọc tiếp/ })).toHaveAttribute('href', '/story/5/chapter/8');
});
