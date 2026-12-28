import { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBars, faChevronDown, faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons';
import config from '~/config';
import brandIcon from '~/assets/images/metruyenchu-icon.jpg';
import defaultAvatar from '~/assets/images/default_user.jpg';
import { AuthContext } from '~/utils/AuthContext';
import * as categoryService from '~/services/categoryService';
import './Header.scss';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000';

function Header() {
  const navigate = useNavigate();
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [categories, setCategories] = useState([]);
  const { isLoggedIn, userAvatar, logout, userRole } = useContext(AuthContext);

  useEffect(() => {
    categoryService.getCategories().then((data) => setCategories(data.items || [])).catch(() => setCategories([]));
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    if (searchValue.trim()) navigate(`/search?tukhoa=${encodeURIComponent(searchValue.trim())}`);
  };

  const closeMenus = () => {
    setActiveDropdown(null);
    setMobileOpen(false);
  };

  const accountLinks = isLoggedIn ? [
    { title: 'Truyện yêu thích', to: '/favorites' },
    { title: 'Lịch sử đọc', to: '/history' },
    { title: 'Cài đặt tài khoản', to: '/settings' },
    { title: 'Đổi mật khẩu', to: '/change-password' },
    ...(userRole === 'admin' ? [
      { title: 'Thống kê quản trị', to: '/admin/data' },
      { title: 'Quản lý bình luận', to: '/admin/comments' },
    ] : []),
    ...(['admin', 'author'].includes(userRole) ? [{ title: 'Quản lý truyện', to: '/admin/stories' }] : []),
  ] : [
    { title: 'Đăng nhập', to: '/login' },
    { title: 'Đăng ký', to: '/register' },
  ];

  const dropdown = (id, label, children) => (
    <div className={`header-menu ${activeDropdown === id ? 'is-open' : ''}`}>
      <button type="button" onClick={() => setActiveDropdown(activeDropdown === id ? null : id)}>
        {label}<FontAwesomeIcon icon={faChevronDown} />
      </button>
      {activeDropdown === id && <div className={`header-dropdown header-dropdown--${id}`}>{children}</div>}
    </div>
  );

  return (
    <header className="site-header">
      <div className="site-header__main grid wide">
        <Link to={config.routes.home} className="site-brand" onClick={closeMenus}>
          <img src={brandIcon} alt="" />
          <span>Mê Truyện Chữ</span>
        </Link>
        <button className="site-header__mobile" type="button" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Mở menu">
          <FontAwesomeIcon icon={faBars} />
        </button>
        <nav className={`site-header__nav ${mobileOpen ? 'is-open' : ''}`}>
          {dropdown('categories', 'Thể loại', (
            <div className="category-grid">
              {categories.map((category) => (
                <Link key={category.slug} to={`/category/${category.slug}`} onClick={closeMenus}>
                  {category.name}<small>{category.storyCount}</small>
                </Link>
              ))}
            </div>
          ))}
          {dropdown('ranking', 'Bảng xếp hạng', (
            <>
              <Link to="/category?sort=updated" onClick={closeMenus}>Mới cập nhật</Link>
              <Link to="/category?sort=hot" onClick={closeMenus}>Truyện Hot</Link>
              <Link to="/category?sort=rating" onClick={closeMenus}>Đánh giá cao</Link>
              <Link to="/category?status=Hoàn thành" onClick={closeMenus}>Truyện Full</Link>
            </>
          ))}
          {dropdown('chapters', 'Số chương', (
            <>
              <Link to="/category?chapterRange=under-100" onClick={closeMenus}>Dưới 100 chương</Link>
              <Link to="/category?chapterRange=100-499" onClick={closeMenus}>100 - 499 chương</Link>
              <Link to="/category?chapterRange=500-999" onClick={closeMenus}>500 - 999 chương</Link>
              <Link to="/category?chapterRange=1000-plus" onClick={closeMenus}>Từ 1000 chương</Link>
            </>
          ))}
        </nav>
        <form className="site-search" onSubmit={submitSearch}>
          <input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Tìm tên truyện, tác giả..." aria-label="Từ khóa tìm kiếm" />
          <button type="submit" aria-label="Tìm kiếm"><FontAwesomeIcon icon={faMagnifyingGlass} /></button>
        </form>
        <div className={`header-menu account-menu ${activeDropdown === 'account' ? 'is-open' : ''}`}>
          <button type="button" onClick={() => setActiveDropdown(activeDropdown === 'account' ? null : 'account')}>
            <img
              src={isLoggedIn && userAvatar.startsWith('/uploads') ? `${BACKEND_URL}${userAvatar}` : (isLoggedIn ? userAvatar : defaultAvatar)}
              alt="Tài khoản"
              onError={(event) => { event.currentTarget.src = defaultAvatar; }}
            />
            <span>{isLoggedIn ? 'Tài khoản' : 'Đăng nhập'}</span>
            <FontAwesomeIcon icon={faChevronDown} />
          </button>
          {activeDropdown === 'account' && (
            <div className="header-dropdown header-dropdown--account">
              {accountLinks.map((item) => <Link key={item.title} to={item.to} onClick={closeMenus}>{item.title}</Link>)}
              {isLoggedIn && <button type="button" onClick={() => { logout(); closeMenus(); navigate('/login'); }}>Đăng xuất</button>}
            </div>
          )}
        </div>
      </div>
      <div className="site-header__tagline">
        <div className="grid wide">Đọc truyện chữ chọn lọc, cập nhật liên tục và gợi ý đúng sở thích.</div>
      </div>
    </header>
  );
}

export default Header;
