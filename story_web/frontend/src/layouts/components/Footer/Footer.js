import { Link } from 'react-router-dom';
import brandIcon from '~/assets/images/metruyenchu-icon.jpg';
import './Footer.scss';

function Footer() {
  return (
    <footer className="footer">
      <div className="grid wide footer__inner">
        <div className="footer__brand">
          <img src={brandIcon} alt="" />
          <div><strong>Mê Truyện Chữ</strong><p>Khám phá kho truyện chữ chọn lọc, cập nhật liên tục trên mọi thiết bị.</p></div>
        </div>
        <nav>
          <Link to="/category?sort=updated">Mới cập nhật</Link>
          <Link to="/category?sort=hot">Truyện Hot</Link>
          <Link to="/category?sort=rating">Truyện hay</Link>
          <Link to="/category?status=Hoàn thành">Truyện Full</Link>
        </nav>
        <small>Project học tập. Nội dung truyện thuộc về tác giả và nguồn cung cấp tương ứng.</small>
      </div>
    </footer>
  );
}

export default Footer;
