import { useCallback, useEffect, useState } from 'react';
import request from '~/utils/request';
import { toast } from '~/utils/toast-message';
import './EpubImportPage.scss';

const initialOptions = {
  mode: 'create',
  storyId: '',
  storyname: '',
  author: '',
  content: '',
  types: 'Khác',
  status: 'Hoàn thành',
};

const phaseLabels = {
  inspecting: 'Đang nhận diện file',
  ready: 'Sẵn sàng cấu hình',
  waiting: 'Đang chờ worker',
  parsing: 'Đang phân tích sách',
  'creating-story': 'Đang tạo truyện',
  importing: 'Đang nhập chương',
  indexing: 'Đang tạo hàng đợi AI',
  completed: 'Đã hoàn tất',
  failed: 'Nhập thất bại',
  'waiting-retry': 'Đang chờ tự thử lại',
  'rolled-back': 'Đã hoàn tác',
};

const formatTime = (value) => value
  ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value))
  : 'Chưa có';

function Progress({ value, total, label }) {
  const percent = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="import-progress">
      <div><span>{label}</span><strong>{value.toLocaleString('vi-VN')}/{total.toLocaleString('vi-VN')}</strong></div>
      <div className="import-progress__track"><span style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function EpubImportPage() {
  const [jobs, setJobs] = useState([]);
  const [stories, setStories] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const [options, setOptions] = useState(initialOptions);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const [jobResponse, storyResponse] = await Promise.all([
      request.get('/imports'),
      request.get('/stories/manage'),
    ]);
    setJobs(jobResponse.data);
    setStories(Array.isArray(storyResponse.data) ? storyResponse.data : storyResponse.data.items || []);
  }, []);

  useEffect(() => {
    load().catch(() => {});
    const timer = setInterval(() => load().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [load]);

  const inspect = async (file) => {
    if (!file) return;
    if (file.size > 250 * 1024 * 1024) {
      toast({ title: 'File quá lớn', message: 'Kích thước tối đa là 250 MB.', type: 'warning', duration: 3000 });
      return;
    }
    setUploading(true);
    try {
      const data = new FormData();
      data.append('epub', file);
      const response = await request.post('/imports/epub/inspect', data);
      const job = response.data;
      setSelectedJob(job);
      setOptions({
        ...initialOptions,
        storyname: job.preview.title,
        author: job.preview.author,
      });
      await load();
    } catch (error) {
      toast({ title: 'Không thể đọc sách', message: error.response?.data?.message || error.message, type: 'error', duration: 5000 });
      await load();
    } finally {
      setUploading(false);
    }
  };

  const start = async (event) => {
    event.preventDefault();
    if (!selectedJob) return;
    try {
      await request.post(`/imports/${selectedJob.id}/start`, options);
      toast({ title: 'Đã đưa vào hàng đợi', message: 'Tiến độ nhập sẽ tự cập nhật bên dưới.', type: 'success', duration: 3000 });
      setSelectedJob(null);
      await load();
    } catch (error) {
      toast({ title: 'Không thể bắt đầu', message: error.response?.data?.message || error.message, type: 'error', duration: 4000 });
    }
  };

  const action = async (job, name) => {
    if (name === 'rollback' && !window.confirm('Hoàn tác dữ liệu đã được job này thêm vào?')) return;
    if (name === 'delete' && !window.confirm('Xóa job và file đã tải lên?')) return;
    try {
      if (name === 'delete') await request.delete(`/imports/${job.id}`);
      else await request.post(`/imports/${job.id}/${name}`);
      await load();
    } catch (error) {
      toast({ title: 'Thao tác thất bại', message: error.response?.data?.message || error.message, type: 'error', duration: 4000 });
    }
  };

  const configure = (job) => {
    setSelectedJob(job);
    setOptions({ ...initialOptions, storyname: job.preview.title, author: job.preview.author });
  };

  return (
    <main className="epub-import-page">
      <div className="epub-import-page__heading">
        <div><span>Thư viện</span><h1>Nhập sách EPUB, TXT hoặc 7z</h1></div>
        <label className={uploading ? 'is-disabled' : ''}>
          {uploading ? 'Đang nhận diện...' : 'Chọn file sách'}
          <input type="file" accept=".epub,.txt,.7z,application/epub+zip,text/plain,application/x-7z-compressed" disabled={uploading} onChange={(event) => inspect(event.target.files[0])} />
        </label>
      </div>
      <p className="epub-import-page__note">
        Hệ thống tự nhận diện định dạng theo nội dung file, hỗ trợ tối đa 250 MB và tự tiếp tục nếu worker bị gián đoạn.
      </p>

      {selectedJob && (
        <form className="epub-preview" onSubmit={start}>
          <section>
            <h2>Xem trước sách</h2>
            <dl>
              <div><dt>Định dạng</dt><dd>{selectedJob.sourceFormat?.toUpperCase()}</dd></div>
              <div><dt>Số chương</dt><dd>{selectedJob.preview.chapterCount?.toLocaleString('vi-VN')}</dd></div>
              <div><dt>Chương đầu</dt><dd>{selectedJob.preview.firstChapter}</dd></div>
              <div><dt>Chương cuối</dt><dd>{selectedJob.preview.lastChapter}</dd></div>
              <div><dt>Ảnh bìa</dt><dd>{selectedJob.preview.hasCover ? 'Có' : 'Không'}</dd></div>
              <div><dt>Bỏ qua</dt><dd>{selectedJob.preview.skippedCount || 0} trang bìa/mục lục</dd></div>
            </dl>
          </section>
          <section className="epub-preview__form">
            <label>Chế độ
              <select value={options.mode} onChange={(event) => setOptions({ ...options, mode: event.target.value })}>
                <option value="create">Tạo truyện mới</option>
                <option value="append">Thêm vào truyện hiện có</option>
              </select>
            </label>
            {options.mode === 'append' && (
              <label>Truyện đích
                <select required value={options.storyId} onChange={(event) => setOptions({ ...options, storyId: event.target.value })}>
                  <option value="">Chọn truyện</option>
                  {stories.map((story) => <option value={story.id} key={story.id}>{story.storyname}</option>)}
                </select>
              </label>
            )}
            {options.mode === 'create' && (
              <>
                <label>Tên truyện<input required value={options.storyname} onChange={(event) => setOptions({ ...options, storyname: event.target.value })} /></label>
                <label>Tác giả<input required value={options.author} onChange={(event) => setOptions({ ...options, author: event.target.value })} /></label>
                <label>Thể loại, cách nhau bởi dấu phẩy<input value={options.types} onChange={(event) => setOptions({ ...options, types: event.target.value })} /></label>
                <label>Trạng thái
                  <select value={options.status} onChange={(event) => setOptions({ ...options, status: event.target.value })}>
                    <option>Hoàn thành</option><option>Đang cập nhật</option><option>Tạm ngưng</option>
                  </select>
                </label>
                <label className="is-wide">Giới thiệu<textarea value={options.content} onChange={(event) => setOptions({ ...options, content: event.target.value })} /></label>
              </>
            )}
            <button type="submit">Bắt đầu nhập</button>
          </section>
        </form>
      )}

      <section className="epub-jobs">
        <h2>Lịch sử nhập</h2>
        {!jobs.length && <p>Chưa có file sách nào được tải lên.</p>}
        {jobs.map((job) => (
          <article key={job.id}>
            <div className="epub-jobs__title">
              <div><strong>{job.originalName}</strong><small>#{job.id} · {job.sourceFormat?.toUpperCase() || 'Đang nhận diện'}</small></div>
              <span className={`status status--${job.status}`}>{phaseLabels[job.phase] || job.phase || job.status}</span>
            </div>
            <Progress value={job.parsedChapters || 0} total={job.totalChapters || 0} label="Đã phân tích" />
            <Progress value={job.processedChapters || 0} total={job.totalChapters || 0} label="Đã nhập" />
            <p>Bỏ qua {job.skippedChapters || 0} chương trùng · Hoạt động gần nhất: {formatTime(job.heartbeatAt || job.updatedAt)}</p>
            {job.warnings?.length > 0 && <details><summary>{job.warnings.length} cảnh báo</summary>{job.warnings.map((warning, index) => <p key={`${warning.sourcePath}-${index}`}>{warning.title || warning.sourcePath}: {warning.reason}</p>)}</details>}
            {job.lastError && <small className="epub-jobs__error">{job.errorCode ? `${job.errorCode}: ` : ''}{job.lastError}</small>}
            <div className="epub-jobs__actions">
              {job.status === 'preview' && <button type="button" onClick={() => configure(job)}>Cấu hình</button>}
              {job.status === 'failed' && <button type="button" onClick={() => action(job, 'retry')}>Thử lại / tự phục hồi</button>}
              {['completed', 'failed'].includes(job.status) && <button type="button" onClick={() => action(job, 'rollback')}>Hoàn tác</button>}
              {!['processing', 'completed'].includes(job.status) && <button className="is-muted" type="button" onClick={() => action(job, 'delete')}>Xóa job</button>}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}

export default EpubImportPage;
