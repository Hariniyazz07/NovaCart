# NovaCart
## Full-Stack E-Commerce Platform

NovaCart is a full-stack e-commerce web application designed to provide a complete online shopping experience. It includes customer authentication, product management, shopping cart functionality, order processing, payment integration, and an administrative dashboard.

Built using React, TypeScript, Node.js, Express.js, MySQL, Prisma ORM, and Razorpay.

---

## 1. Key Features

### Customer Module
- User registration and login
- Browse and search products
- Category filtering
- Shopping cart management
- Quantity updates and item removal
- Checkout with delivery information
- Online payment through Razorpay
- Order history and payment status tracking

### Admin Module
- Secure admin authentication
- Role-based access control
- Dashboard with business analytics
- Product creation, editing, and deletion
- Product search and stock management
- Order management and status updates
- Customer information and order history
- Payment information monitoring

### Payment Module
- Razorpay Checkout integration
- Server-side payment amount calculation
- Payment signature verification
- Webhook signature validation
- Duplicate webhook event protection
- Payment status tracking
- Stock reservation and restoration safeguards

**Payment status:** Razorpay Test Mode is implemented and tested. Live payments are not enabled.

---

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | CSS |
| Backend | Node.js, Express.js, TypeScript |
| Database | MySQL |
| ORM | Prisma ORM |
| Authentication | JWT, bcryptjs |
| Payment Gateway | Razorpay |
| Automated Testing | Playwright |
| Version Control | Git and GitHub |

---

## 3. Project Structure

```text
NovaCart/
|
|-- README.md
|-- .gitignore
|
|-- app/
    |
    |-- backend/
    |   |-- prisma/
    |   |   |-- migrations/
    |   |
    |   |-- scripts/
    |   |-- src/
    |       |-- middleware/
    |       |-- routes/
    |       |-- scripts/
    |
    |-- frontend/
    |   |-- public/
    |   |-- src/
    |       |-- auth/
    |       |-- components/
    |       |-- context/
    |       |-- pages/
    |       |-- services/
    |
    |-- tests/
    |   |-- e2e/
    |
    |-- scripts/
    |-- playwright.config.ts
    |-- package.json
```

---

## 4. Getting Started

### Prerequisites

Make sure the following are installed:

- Node.js and npm
- MySQL Server
- Git
- VS Code (recommended)

### Step 1: Clone the Repository

```bash
git clone https://github.com/Hariniyazz07/NovaCart.git
cd NovaCart
```

### Step 2: Install Dependencies

Install project dependencies:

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

### Step 3: Configure MySQL

Create the application database:

```sql
CREATE DATABASE novacart_db;
```

Create the backend environment file:

`app/backend/.env`

Configure your own database credentials and application secrets:

```env
DATABASE_URL="mysql://YOUR_DB_USER:YOUR_DB_PASSWORD@localhost:3306/novacart_db"
JWT_SECRET="YOUR_LONG_RANDOM_SECRET"
PORT=5000

RAZORPAY_KEY_ID="YOUR_RAZORPAY_TEST_KEY_ID"
RAZORPAY_KEY_SECRET="YOUR_RAZORPAY_TEST_KEY_SECRET"
RAZORPAY_WEBHOOK_SECRET="YOUR_RAZORPAY_TEST_WEBHOOK_SECRET"
```

Never upload `.env` files or credentials to GitHub.

### Step 4: Configure Prisma

From the backend directory:

```bash
npx prisma generate
npx prisma migrate deploy
```

This generates Prisma Client and applies the existing database migrations.

### Step 5: Create an Admin Account

Configure the admin environment variables in the backend environment:

```env
ADMIN_NAME="Your Admin Name"
ADMIN_EMAIL="your-admin@example.com"
ADMIN_PASSWORD="YOUR_STRONG_ADMIN_PASSWORD"
```

Run the admin creation script:

```bash
npm run create-admin
```

Use your configured admin credentials to access the admin dashboard.

### Step 6: Start the Backend

From `app/backend`:

```bash
npm run dev
```

Backend URL:

`http://localhost:5000`

Health endpoint:

`http://localhost:5000/api/health`

### Step 7: Start the Frontend

Open a second terminal:

```bash
cd NovaCart/app/frontend
npm run dev
```

Frontend URL:

`http://localhost:5173`

Open the frontend URL in your browser to access NovaCart.

---

## 5. Automated Testing

NovaCart includes Playwright end-to-end tests covering:

- Application smoke tests
- User authentication and authorization
- Shopping cart operations
- Payment security
- Admin access control
- Security regression scenarios

### Test Database

The test environment uses a separate MySQL database named `novacart_test_db`.

Configure `app/backend/.env.test` with the appropriate test database connection before running tests.

### Run Tests

From the `app` directory:

```bash
npx playwright install chromium
npm test -- npx playwright test
```

### Test Results

**59 out of 59 automated tests passed** in the completed regression run.

Additional checks included:

- Frontend production build
- Backend TypeScript validation
- Prisma schema validation
- Test database migration verification

---

## 6. Security Features

The application implements:

- Password hashing using bcryptjs
- JWT-based authentication
- Role-based admin authorization
- Customer-specific cart and order access
- Server-side checkout calculations
- Razorpay payment signature verification
- Webhook signature validation
- Duplicate webhook event protection
- Separate test database safeguards

Further security hardening and production review are required before handling real customer payments.

---

## 7. Payment Integration

NovaCart uses Razorpay Checkout for online payment processing.

The backend manages:

1. Payment order creation
2. Payment signature verification
3. Payment status updates
4. Webhook validation
5. Duplicate event protection

**Note:** Only Razorpay Test Mode has been configured and tested. Live payment processing is not enabled.

---

## 8. Future Enhancements

- Production deployment
- Product image upload and storage
- Email notifications
- Refund management
- Enhanced security and rate limiting
- Additional browser automation tests
- Improved analytics and reporting

---

## 9. Project Information

| Detail | Information |
|---|---|
| Project Name | NovaCart |
| Project Type | Full-Stack E-Commerce Application |
| Development Status | Core implementation completed |
| Payment Mode | Razorpay Test Mode |
| Testing | 59/59 Playwright tests passed |
| Repository | [NovaCart on GitHub](https://github.com/Hariniyazz07/NovaCart) |

---

## 10. Repository

GitHub: https://github.com/Hariniyazz07/NovaCart

If you find this project interesting, consider giving the repository a star.

**NovaCart - A Full-Stack E-Commerce Platform.**