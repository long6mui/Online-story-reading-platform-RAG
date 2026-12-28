import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as categoryService from '~/services/categoryService';

function ListCategory() {
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    categoryService.getCategories().then((data) => setCategories(data.items || [])).catch(() => setCategories([]));
  }, []);
  return (
    <section className="section-list-category">
      <div className="section-heading"><span>Thể loại</span></div>
      <ul className="list-category">
        {categories.slice(0, 18).map((category) => (
          <li key={category.slug}><Link to={`/category/${category.slug}`}>{category.name}<small>{category.storyCount}</small></Link></li>
        ))}
      </ul>
    </section>
  );
}

export default ListCategory;
