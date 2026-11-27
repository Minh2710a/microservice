'use client';

// vd: "Giá của sản phẩm X trong giỏ hàng đã thay đổi từ 500.000đ thành 550.000đ"
// alert.type: PRICE_CHANGED, OUT_OF_STOCK, INSUFFICIENT_STOCK
// TODO: hien noi dung theo type, PRICE_CHANGED thi co nut Accept -> acceptPriceChanges()
export default function PriceChangeAlert({ alert }) {
  return <div>{alert.type}</div>;
}
