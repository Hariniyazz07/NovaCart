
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
          <h1>Payment captured, order cancelled</h1>
          <p>
            Razorpay captured this payment after the order was cancelled.
            Refunds are not processed automatically in this phase. Contact
            NovaCart support with order ID {order.id}.
          </p>
          <Link to="/orders" className="success-home-button">
            View My Orders
          </Link>
          <Link to="/" className="success-home-button">
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  if (!order || order.paymentStatus !== 'CAPTURED') {
    return (
      <div className="success-page">
        <div className="success-card">
          <h1>Payment confirmation pending</h1>
          <p>We only show order confirmation after Razorpay verifies the payment.</p>
          <Link to="/orders" className="success-home-button">
            View My Orders
          </Link>
          <Link to="/" className="success-home-button">
            Continue Shopping
          </Link>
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
          Your order has been successfully placed.
          We've saved your order details.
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

        <Link to="/" className="success-home-button">
          Continue Shopping <ArrowRight size={17} />
        </Link>

      </div>
    </main>
  );
}

export default OrderSuccess;
