# NovaCart ðŸ›ï¸
### Full-Stack E-Commerce Platform

NovaCart is a full-stack e-commerce web application built to provide a complete online shopping experience, with customer accounts, product management, shopping carts, order processing, payment integration and an administrative dashboard.

The project combines a React and TypeScript frontend with a Node.js and Express backend, MySQL database management through Prisma ORM, and Razorpay for payment processing.

---

## âœ¨ Features

### Customer Features
- User registration and login.
- Browse products and explore categories.
- Search and filter products.
- View product details, prices and availability.
- Add products to a personal shopping cart.
- Update quantities and remove cart items.
- Checkout with delivery information.
- Razorpay payment integration.
- View order history and payment status.

### Admin Features
- Secure admin authentication and role-based access.
- Dashboard with business statistics and revenue insights.
- Product creation, editing and deletion.
- Product search, filtering and stock management.
- View and manage customer orders.
- Update order statuses.
- View customer information and order history.
- Monitor payment information.

### Payment Features
- Razorpay Checkout integration.
- Server-side payment amount calculation.
- Payment signature verification.
- Webhook signature validation.
- Duplicate webhook event protection.
- Payment status tracking.
- Stock reservation and restoration safeguards.

**Payment mode:** Razorpay Test Mode. Live payment processing has not been enabled.

---

## ðŸ› ï¸ Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js, Express.js, TypeScript |
| Database | MySQL |
| ORM | Prisma ORM |
| Authentication | JWT, bcryptjs |
| Payment Gateway | Razorpay |
| Testing | Playwright |
| Version Control | Git, GitHub |

---

## ðŸ—ï¸ Project Structure

```text
NovaCart/
â”‚
â”œâ”€â”€ README.md
â”œâ”€â”€ .gitignore
â”‚
â””â”€â”€ app/
    â”‚
    â”œâ”€â”€ backend/
    â”‚   â”œâ”€â”€ prisma/
    â”‚   â”‚   â””â”€â”€ migrations/
    â”‚   â”œâ”€â”€ scripts/
    â”‚   â”œâ”€â”€ src/
    â”‚   â”‚   â”œâ”€â”€ middleware/
    â”‚   â”‚   â”œâ”€â”€ routes/
    â”‚   â”‚   â””â”€â”€ scripts/
    â”‚   â”œâ”€â”€ prisma.config.ts
    â”‚   â””â”€â”€ package.json
    â”‚
    â”œâ”€â”€ frontend/
    â”‚   â”œâ”€â”€ public/
    â”‚   â”œâ”€â”€ src/
    â”‚   â”‚   â”œâ”€â”€ auth/
    â”‚   â”‚   â”œâ”€â”€ components/
    â”‚   â”‚   â”œâ”€â”€ context/
    â”‚   â”‚   â”œâ”€â”€ pages/
    â”‚   â”‚   â””â”€â”€ services/
    â”‚   â””â”€â”€ package.json
    â”‚
    â”œâ”€â”€ tests/
    â”‚   â””â”€â”€ e2e/
    â”‚
    â”œâ”€â”€ scripts/
    â”œâ”€â”€ playwright.config.ts
    â””â”€â”€ package.json
```

---

## âš™ï¸ Getting Started

### 1. Prerequisites

Install the following before running the project:

- Node.js and npm
- MySQL Server
- Git
- VS Code (recommended)

### 2. Clone the Repository

```bash
git clone https://github.com/Hariniyazz07/NovaCart.git
cd NovaCart
```

### 3. Install Dependencies

Install the Playwright and project-level dependencies:

```bash
cd app
npm install
```

Install backend dependencies:

```bash
cd backend
npm install
```

Install frontend dependencies:

```bash
cd ../frontend
npm install
```

### 4. Configure MySQL

Create a MySQL database:

```sql
CREATE DATABASE novacart_db;
```

Configure the backend environment variables in:

`app/backend/.env`

Use the following variable names and provide your own local credentials:

```env
DATABASE_URL="mysql://YOUR_DB_USER:YOUR_DB_PASSWORD@localhost:3306/novacart_db"

JWT_SECRET="YOUR_LONG_RANDOM_SECRET"

PORT=5000

RAZORPAY_KEY_ID="YOUR_RAZORPAY_TEST_KEY_ID"
RAZORPAY_KEY_SECRET="YOUR_RAZORPAY_TEST_KEY_SECRET"
RAZORPAY_WEBHOOK_SECRET="YOUR_RAZORPAY_TEST_WEBHOOK_SECRET"
```

Never commit `.env` files or expose API secrets publicly.

### 5. Set Up Prisma

From the backend directory, run:

```bash
npx prisma generate
npx prisma migrate deploy
```

This generates the Prisma Client and applies the existing database migrations.

### 6. Create an Admin Account

Configure the following environment variables in the backend process:

```env
ADMIN_NAME="Your Admin Name"
ADMIN_EMAIL="your-admin@example.com"
ADMIN_PASSWORD="YOUR_STRONG_ADMIN_PASSWORD"
```

Then run:

```bash
npm run create-admin
```

Use the resulting admin credentials to access the administrative dashboard. Do not share these credentials publicly.

### 7. Start the Backend

From `app/backend`:

```bash
npm run dev
```

Backend development server:

`http://localhost:5000`

Health endpoint:

`http://localhost:5000/api/health`

### 8. Start the Frontend

Open another terminal and run:

```bash
cd NovaCart/app/frontend
npm run dev
```

Frontend development server:

`http://localhost:5173`

Open the frontend URL in your browser.

---

## ðŸ§ª Testing

NovaCart includes Playwright end-to-end tests covering major application workflows.

The test suite includes:

- Application smoke tests.
- Authentication and authorization tests.
- Shopping cart tests.
- Payment security tests.
- Admin access tests.
- Security regression tests.

The test environment uses a separate MySQL test database. Configure `app/backend/.env.test` to point to `novacart_test_db` before running tests.

From the `app` directory:

```bash
npx playwright install chromium
npm test -- npx playwright test
```

### Test Results

**59 / 59 automated tests passed** in the completed regression run.

Additional verification included frontend production build, backend TypeScript checking, Prisma schema validation and test database migration checks.

---

## ðŸ” Security Considerations

The application includes:

- Password hashing with bcryptjs.
- JWT-based authentication.
- Role-based admin authorization.
- Customer-specific cart and order access.
- Server-side checkout amount calculation.
- Razorpay payment signature verification.
- Webhook signature validation.
- Duplicate webhook event protection.
- Isolated test database safeguards.

The project is intended as a development and portfolio application. Further production hardening, deployment configuration and security review are required before handling real customer payments.

---

## ðŸ’³ Payment Integration

NovaCart integrates Razorpay Checkout for online payment processing.

The backend handles payment order creation, payment verification, payment status updates and webhook validation.

**Important:** Only Razorpay Test Mode has been configured and tested. Live payment credentials and production payment processing are not enabled.

---

## ðŸš€ Future Improvements

- Production deployment.
- Product image upload and storage.
- Email notifications for orders.
- Refund management.
- Enhanced security and rate limiting.
- Additional automated browser tests.
- Improved analytics and reporting.

---

## ðŸ‘©â€ðŸ’» Project Information

**Project:** NovaCart
**Category:** Full-Stack Web Development
**Repository:** [GitHub - NovaCart](https://github.com/Hariniyazz07/NovaCart)
**Status:** Development completed; deployment and further production hardening pending.

---

â­ If you find this project interesting, consider giving the repository a star!

**Built with React, TypeScript, Node.js, MySQL, Prisma and Razorpay.**
