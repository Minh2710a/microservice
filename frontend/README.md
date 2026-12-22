# Giao diện Amazon Clone

Giao diện được xây dựng bằng [Next.js](https://nextjs.org) và khởi tạo bằng [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Chạy giao diện trên máy cá nhân

Trong thư mục `frontend`, chạy một trong các lệnh sau để khởi động máy chủ phát triển.

```bash
npm run dev
# hoặc
yarn dev
# hoặc
pnpm dev
# hoặc
bun dev
```

Mở [http://localhost:3000](http://localhost:3000) trong trình duyệt để xem giao diện. Để chạy cả quy trình đặt hàng và thanh toán, hãy làm theo [hướng dẫn ở thư mục gốc](../README.md#run-checkout-locally).

Bạn có thể chỉnh sửa trang chủ trong tệp [`src/app/page.jsx`](src/app/page.jsx). Trình duyệt sẽ tự động cập nhật giao diện khi bạn lưu thay đổi.

Để tải và tối ưu hóa phông chữ như [Geist](https://vercel.com/font), bạn có thể dùng [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts).

## Tài liệu tham khảo

- [Tài liệu Next.js](https://nextjs.org/docs) giới thiệu các tính năng và API của Next.js.
- [Khóa học Next.js](https://nextjs.org/learn) hướng dẫn từng bước qua các bài tập tương tác.
- [Kho mã nguồn Next.js trên GitHub](https://github.com/vercel/next.js) là nơi bạn có thể xem mã nguồn, gửi phản hồi và đóng góp cho dự án.

## Triển khai trên Vercel

Bạn có thể triển khai ứng dụng Next.js trên [nền tảng Vercel](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) do nhóm phát triển Next.js xây dựng.

Xem [hướng dẫn triển khai Next.js](https://nextjs.org/docs/app/building-your-application/deploying) để biết thêm chi tiết.
