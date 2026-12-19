-- Add justified secondary indexes for frequent storefront, customer, and admin queries.

-- User: admin customer counts and date-filtered customer directory queries
CREATE INDEX `User_role_createdAt_idx` ON `User`(`role`, `createdAt`);

-- Product: storefront category/price filtering, low-stock alerts, and default createdAt sorting
CREATE INDEX `Product_category_price_idx` ON `Product`(`category`, `price`);
CREATE INDEX `Product_stock_idx` ON `Product`(`stock`);
CREATE INDEX `Product_createdAt_idx` ON `Product`(`createdAt`);

-- Order: customer order history, admin status/date filtering, and dashboard timeline queries
CREATE INDEX `Order_userId_createdAt_idx` ON `Order`(`userId`, `createdAt`);
CREATE INDEX `Order_status_createdAt_idx` ON `Order`(`status`, `createdAt`);
CREATE INDEX `Order_createdAt_idx` ON `Order`(`createdAt`);
