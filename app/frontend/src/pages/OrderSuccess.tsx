
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle, Package, ArrowRight } from 'lucide-react';
import type { Order } from '../context/OrderContext';
import './OrderSuccess.css';

function OrderSuccess() {
  const location = useLocation();
  const order = location.state?.order as Order | undefined;

  const formatPrice = (price: number) =>
    price.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    });

  if (order?.status === 'CANCELLED' && order.paymentStatus === 'CAPTURED') {
    return (
      <div className="success-page">
        <div className="success-card">
          <h1>Test payment captured, demo order cancelled</h1>
          <p className="success-description">
            Razorpay Test Mode captured this payment after the order was cancelled.
            Because NovaCart is an educational demo, no real money or refund is involved.
            Order reference: <strong>{order.id}</strong>.
          </p>
          <div className="success-actions">
            <Link to="/orders" className="success-home-button">
              View My Orders
            </Link>
            <Link to="/" className="success-secondary-button">
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!order || order.paymentStatus !== 'CAPTURED') {
    return (
      <div className="success-page">
        <div className="success-card">
          <h1>Payment confirmation pending</h1>
          <p className="success-description">
            We only show order confirmation after Razorpay Test Mode verifies the payment.
          </p>
          <div className="success-actions">
            <Link to="/orders" className="success-home-button">
              View My Orders
            </Link>
            <Link to="/" className="success-secondary-button">
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="success-page">
      <div className="success-card">

        <div className="success-icon">
          <CheckCircle size={42} />
        </div>

        <p className="success-eyebrow">ORDER CONFIRMED</p>

        <h1>Thank you for your order!</h1>

        <p className="success-description">
          Your demonstration order has been recorded and verified in Razorpay Test Mode.
          No real money was charged and no physical shipment will be dispatched.
        </p>

        <div className="order-id-box">
          <span>YOUR ORDER ID</span>
          <strong>{order.id}</strong>
        </div>

        {/* Order Details */}
        <div className="success-order-details">
          <h2>
            <Package size={19} />
            Order Details
          </h2>

          {order.items.map((item) => (
            <div className="success-product" key={item.id}>
              <span>
                {item.name} × {item.quantity}
              </span>

              <strong>
                {formatPrice(item.price * item.quantity)}
              </strong>
            </div>
          ))}

          <div className="success-total">
            <span>Total Paid</span>
            <strong>{formatPrice(order.total)}</strong>
          </div>

          <p className="success-status">
            Status: {order.status}
          </p>
        </div>

        {/* Delivery Information */}
        <div className="success-delivery-details">
          <h2>Delivery Information</h2>

          <p>
            <strong>Name:</strong> {order.deliveryDetails.name}
          </p>

          <p>
            <strong>Email:</strong> {order.deliveryDetails.email}
          </p>

          <p>
            <strong>Phone:</strong> {order.deliveryDetails.phone}
          </p>

          <p>
            <strong>Address:</strong> {order.deliveryDetails.address}
          </p>

          <p>
            <strong>Location:</strong>{' '}
            {order.deliveryDetails.city}, {order.deliveryDetails.state} -{' '}
            {order.deliveryDetails.pincode}
          </p>
        </div>

        <div className="success-actions">
          <Link to="/orders" className="success-home-button">
            View My Orders <ArrowRight size={17} />
          </Link>
          <Link to="/" className="success-secondary-button">
            Continue Shopping
          </Link>
        </div>

      </div>
    </main>
  );
}

export default OrderSuccess;
