'use client';

// TODO: hien danh sach san pham + nut "Add to cart" + phan trang
export default function SearchResults({ products }) {
  return <div>{products.length === 0 && <p>No results.</p>}</div>;
}
