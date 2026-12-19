import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Store,
  Users,
  X,
  Eye,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAccessibleModal } from '../hooks/useAccessibleModal';
import {
  getAdminOrder,
  getAdminOrders,
  updateAdminOrderStatus,
  type AdminOrder,
} from '../services/api';
import './AdminOrders.css';

type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

type OrderStatusFilter = 'ALL' | OrderStatus | 'PAID_CANCELLED';

const statusOptions: OrderStatusFilter[] = [
  'ALL',
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'PAID_CANCELLED',
];

const isPaidCancelled = (order: AdminOrder) =>
  order.status === 'CANCELLED' && order.payment?.status === 'CAPTURED';

const formatCurrency = (value: number | string) =>
  Number(value).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  });

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const allowedNextStatuses = (status: OrderStatus): OrderStatus[] => {
  if (status === 'PENDING') return ['CONFIRMED', 'CANCELLED'];
  if (status === 'CONFIRMED') return ['SHIPPED', 'CANCELLED'];
  if (status === 'SHIPPED') return ['DELIVERED', 'CANCELLED'];
  return [];
};

function AdminOrders() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedOrderId = searchParams.get('orderId');
  const requestedStatus = searchParams.get('status');
  const initialStatus: OrderStatusFilter = statusOptions.includes(
    requestedStatus as OrderStatusFilter
  )
    ? (requestedStatus as OrderStatusFilter)
    : 'ALL';
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<OrderStatusFilter>(initialStatus);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [detailOrder, setDetailOrder] = useState<AdminOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusOrder, setStatusOrder] = useState<AdminOrder | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('CONFIRMED');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError('');

      getAdminOrders(token, {
        search,
        status,
        startDate,
        endDate,
        sortBy,
        sortOrder,
        page,
        pageSize: 12,
      })
        .then((result) => {
          if (cancelled) return;
          setOrders(result.orders);
          setTotal(result.pagination.total);
          setTotalPages(result.pagination.totalPages);
        })
        .catch((reason) => {
          if (!cancelled) {
            setError(
              reason instanceof Error
                ? reason.message
                : 'Unable to load orders.'
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, search ? 300 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [
    token,
    search,
    status,
    startDate,
    endDate,
    sortBy,
    sortOrder,
    page,
    reloadKey,
  ]);

  useEffect(() => {
    if (!success) return;
    const timeout = window.setTimeout(() => setSuccess(''), 3000);
    return () => window.clearTimeout(timeout);
  }, [success]);

  const {
    modalRef: detailModalRef,
    captureTrigger: captureDetailTrigger,
    clearTrigger: clearDetailTrigger,
  } = useAccessibleModal({
    isOpen: detailOrder !== null,
    onClose: () => setDetailOrder(null),
    initialFocusSelector: '.admin-modal-close:not([disabled])',
  });

  const {
    modalRef: statusModalRef,
    captureTrigger: captureStatusTrigger,
  } = useAccessibleModal({
    isOpen: statusOrder !== null,
    onClose: () => setStatusOrder(null),
    canClose: !statusLoading,
    initialFocusSelector: '.admin-cancel-button:not([disabled])',
  });

  useEffect(() => {
    if (!token || !requestedOrderId) return;
    const orderId = Number(requestedOrderId);
    if (!Number.isInteger(orderId) || orderId <= 0) return;

    let cancelled = false;
    clearDetailTrigger();
    getAdminOrder(token, orderId)
      .then((order) => {
        if (!cancelled) setDetailOrder(order);
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load order details.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, requestedOrderId, clearDetailTrigger]);

  const openDetails = async (order: AdminOrder) => {
    if (!token || detailOrder || detailLoading || statusOrder || statusLoading) return;
    captureDetailTrigger();
    setDetailLoading(true);
    setError('');
    try {
      setDetailOrder(await getAdminOrder(token, order.id));
    } catch (reason) {
      clearDetailTrigger();
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to load order details.'
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const openStatusDialog = (order: AdminOrder) => {
    if (detailOrder || detailLoading || statusOrder || statusLoading) return;
    captureStatusTrigger();
    const next = allowedNextStatuses(order.status)[0];
    if (!next) {
      setError(
        order.status === 'DELIVERED'
          ? 'Delivered orders are complete and cannot be changed.'
          : 'Cancelled orders cannot be changed.'
      );
      return;
    }
    setStatusOrder(order);
    setNextStatus(next);
    setStatusError('');
  };

  const handleStatusUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !statusOrder || statusLoading) return;

    setStatusLoading(true);
    setStatusError('');
    try {
      await updateAdminOrderStatus(token, statusOrder.id, nextStatus);
      setSuccess(
        nextStatus === 'CANCELLED'
          ? 'Order cancelled and inventory restored.'
          : 'Order status updated successfully.'
      );
      setStatusOrder(null);
      setReloadKey((current) => current + 1);
    } catch (reason) {
      setStatusError(
        reason instanceof Error
          ? reason.message
          : 'Unable to update order status.'
      );
    } finally {
      setStatusLoading(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="admin-shell">
      {mobileNavOpen && (
        <button
          className="admin-mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`admin-sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="admin-brand">
          <Link to="/" className="admin-brand-link">
            NOVA<span>CART.</span>
          </Link>
          <button
            className="admin-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="admin-navigation" aria-label="Admin navigation">
          <span className="admin-nav-label">WORKSPACE</span>
          <Link
            to="/admin"
            className="admin-nav-item"
            onClick={() => setMobileNavOpen(false)}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </Link>
          <Link
            to="/admin/products"
            className="admin-nav-item"
            onClick={() => setMobileNavOpen(false)}
          >
            <Package size={18} />
            <span>Products</span>
          </Link>
          <Link
            to="/admin/orders"
            className="admin-nav-item active"
            onClick={() => setMobileNavOpen(false)}
          >
            <ShoppingCart size={18} />
            <span>Orders</span>
          </Link>
          <Link
            to="/admin/customers"
            className="admin-nav-item"
            onClick={() => setMobileNavOpen(false)}
          >
            <Users size={18} />
            <span>Customers</span>
          </Link>
          <div className="admin-nav-item muted" aria-disabled="true">
            <CreditCard size={18} />
            <span>Payments</span>
            <small>Soon</small>
          </div>
        </nav>

        <div className="admin-sidebar-footer">
          <Link to="/" className="admin-nav-item">
            <Store size={18} />
            <span>Back to Store</span>
          </Link>
          <button className="admin-nav-item admin-logout" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button
            className="admin-menu-button"
            aria-label="Open navigation"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={21} />
          </button>
          <div className="admin-profile-actions admin-profile-actions-right">
            <div className="admin-profile">
              <div className="admin-avatar">
                {user?.name?.slice(0, 1).toUpperCase() ?? 'A'}
              </div>
              <div>
                <strong>{user?.name}</strong>
                <span>Administrator</span>
              </div>
            </div>
          </div>
        </header>

        <div className="admin-content">
          <section className="admin-heading admin-order-heading">
            <div>
              <span>FULFILMENT</span>
              <h1>Order management</h1>
              <p>{total} orders from the NovaCart database.</p>
            </div>
          </section>

          {success && (
            <div className="admin-success" role="status">
              {success}
            </div>
          )}

          <section className="admin-panel admin-orders-panel">
            <div className="admin-order-toolbar">
              <label className="admin-order-search">
                <Search size={16} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search order or customer..."
                  aria-label="Search orders"
                />
              </label>

              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as OrderStatusFilter);
                  setPage(1);
                }}
                aria-label="Filter by order status"
              >
                {statusOptions.map((item) => (
                  <option key={item} value={item}>
                    {item === 'ALL'
                      ? 'All statuses'
                      : item === 'PAID_CANCELLED'
                        ? 'Paid · Cancelled (Refund Review)'
                        : item}
                  </option>
                ))}
              </select>

              <label className="admin-order-date">
                <CalendarDays size={15} />
                <input
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Start date"
                />
              </label>

              <label className="admin-order-date">
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="End date"
                />
              </label>

              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(event) => {
                  const [nextSortBy, nextSortOrder] =
                    event.target.value.split(':');
                  setSortBy(nextSortBy);
                  setSortOrder(nextSortOrder as 'asc' | 'desc');
                  setPage(1);
                }}
                aria-label="Sort orders"
              >
                <option value="createdAt:desc">Newest first</option>
                <option value="createdAt:asc">Oldest first</option>
                <option value="total:desc">Total high-low</option>
                <option value="total:asc">Total low-high</option>
                <option value="orderNumber:asc">Order ID A-Z</option>
                <option value="orderNumber:desc">Order ID Z-A</option>
              </select>
            </div>

            {loading ? (
              <div className="admin-loading" role="status">
                <div className="admin-loader" />
                Loading orders...
              </div>
            ) : error ? (
              <div className="admin-error" role="alert">
                <AlertTriangle size={20} />
                <div>
                  <strong>Unable to load orders</strong>
                  <p>{error}</p>
                </div>
                <button onClick={() => setReloadKey((current) => current + 1)}>
                  Retry
                </button>
              </div>
            ) : orders.length === 0 ? (
              <div className="admin-empty">
                <ShoppingCart size={24} />
                <strong>No orders found</strong>
                <p>Try changing the search or date filters.</p>
              </div>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-order-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Date</th>
                        <th>Total</th>
                        <th>Payment</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((order) => (
                        <tr key={order.id}>
                          <td data-label="Order">
                            <strong>#{order.orderNumber}</strong>
                          </td>
                          <td data-label="Customer">
                            <div className="admin-order-customer">
                              <strong>{order.customerName}</strong>
                              <small>{order.email}</small>
                            </div>
                          </td>
                          <td data-label="Date">{formatDate(order.createdAt)}</td>
                          <td data-label="Total">{formatCurrency(order.total)}</td>
                          <td data-label="Payment">
                            <span
                              className={`admin-payment ${
                                order.payment?.status
                                  ? order.payment.status.toLowerCase()
                                  : ''
                              }`}
                            >
                              {order.payment?.status ?? 'Legacy'}
                            </span>
                          </td>
                          <td data-label="Status">
                            <span className={`admin-status ${order.status.toLowerCase()}`}>
                              {order.status}
                            </span>
                            {isPaidCancelled(order) && (
                              <small className="admin-cancel-warning">
                                Refund review
                              </small>
                            )}
                          </td>
                          <td className="admin-order-actions">
                            <button
                              className="admin-view-button"
                              onClick={() => openDetails(order)}
                              aria-label={`View order ${order.orderNumber}`}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              className="admin-status-button"
                              onClick={() => openStatusDialog(order)}
                              disabled={allowedNextStatuses(order.status).length === 0}
                            >
                              Update
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="admin-pagination">
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <div>
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((current) => current - 1)}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage((current) => current + 1)}
                      aria-label="Next page"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {detailLoading && (
        <div
          className="admin-modal-backdrop"
          role="status"
          aria-live="polite"
          aria-busy="true"
          aria-label="Loading order details"
        >
          <div className="admin-loading admin-detail-loading">
            <div className="admin-loader" />
          </div>
        </div>
      )}

      {detailOrder && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDetailOrder(null);
          }}
        >
          <section
            ref={detailModalRef}
            className="admin-order-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-detail-title"
            aria-describedby="order-detail-subtitle"
            tabIndex={-1}
          >
            <button
              className="admin-modal-close"
              aria-label="Close order details"
              onClick={() => setDetailOrder(null)}
            >
              <X size={18} />
            </button>
            <span id="order-detail-subtitle" className="admin-modal-eyebrow">ORDER DETAILS</span>
            <h2 id="order-detail-title">#{detailOrder.orderNumber}</h2>
            {isPaidCancelled(detailOrder) && (
              <div className="admin-cancel-warning" role="alert">
                Payment was CAPTURED after this order was CANCELLED. Stock was not deducted and no automatic refund was issued — reconcile manually in the Razorpay Dashboard.
              </div>
            )}

            <dl className="admin-order-detail-grid">
              <div>
                <dt>Customer</dt>
                <dd>{detailOrder.customerName}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{detailOrder.email}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{detailOrder.phone}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>
                  {[detailOrder.address, detailOrder.city, detailOrder.state, detailOrder.pincode]
                    .filter(Boolean)
                    .join(', ')}
                </dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  {detailOrder.payment
                    ? `${detailOrder.payment.status} · ${detailOrder.payment.currency} · Razorpay`
                    : 'No payment record (legacy order)'}
                </dd>
              </div>
              {detailOrder.payment?.razorpayOrderId && (
                <div>
                  <dt>Razorpay order ID</dt>
                  <dd>{detailOrder.payment.razorpayOrderId}</dd>
                </div>
              )}
              {detailOrder.payment?.razorpayPaymentId && (
                <div>
                  <dt>Payment ID</dt>
                  <dd>{detailOrder.payment.razorpayPaymentId}</dd>
                </div>
              )}
              {detailOrder.payment?.paidAt && (
                <div>
                  <dt>Paid at</dt>
                  <dd>{formatDate(detailOrder.payment.paidAt)}</dd>
                </div>
              )}
              {detailOrder.payment?.failureDescription && (
                <div>
                  <dt>Payment failure</dt>
                  <dd>
                    {detailOrder.payment.failureDescription}
                    {detailOrder.payment.failureCode
                      ? ` (${detailOrder.payment.failureCode})`
                      : ''}
                  </dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={`admin-status ${detailOrder.status.toLowerCase()}`}>
                    {detailOrder.status}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="admin-order-items">
              <div className="admin-order-items-heading">
                <span>ITEM</span>
                <span>QTY</span>
                <span>PRICE</span>
                <span>TOTAL</span>
              </div>
              {detailOrder.items?.map((item) => (
                <div className="admin-order-item" key={item.id}>
                  <div>
                    {item.product?.imageUrl && (
                      <img src={item.product.imageUrl} alt="" />
                    )}
                    <strong>{item.productName}</strong>
                  </div>
                  <span>{item.quantity}</span>
                  <span>{formatCurrency(item.price)}</span>
                  <strong>
                    {formatCurrency(Number(item.price) * item.quantity)}
                  </strong>
                </div>
              ))}
            </div>

            <div className="admin-order-totals">
              <div>
                <span>Subtotal</span>
                <strong>{formatCurrency(detailOrder.subtotal ?? 0)}</strong>
              </div>
              <div>
                <span>Delivery</span>
                <strong>{formatCurrency(detailOrder.deliveryFee ?? 0)}</strong>
              </div>
              <div>
                <span>Total</span>
                <strong>{formatCurrency(detailOrder.total)}</strong>
              </div>
            </div>
          </section>
        </div>
      )}

      {statusOrder && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !statusLoading) setStatusOrder(null);
          }}
        >
          <section
            ref={statusModalRef}
            className="admin-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-status-title"
            aria-describedby="order-status-description"
            aria-busy={statusLoading}
            tabIndex={-1}
          >
            <button
              className="admin-modal-close"
              aria-label="Close status confirmation"
              onClick={() => {
                if (!statusLoading) setStatusOrder(null);
              }}
              disabled={statusLoading}
            >
              <X size={18} />
            </button>
            <div
              className={`admin-confirm-icon ${
                nextStatus === 'CANCELLED' ? 'cancel' : ''
              }`}
            >
              <ShoppingCart size={20} />
            </div>
            <h2 id="order-status-title">Update order status?</h2>
            <p id="order-status-description">
              Change <strong>#{statusOrder.orderNumber}</strong> from{' '}
              <strong>{statusOrder.status}</strong> to{' '}
              <strong>{nextStatus}</strong>.
            </p>
            {nextStatus === 'CANCELLED' && (
              <p className="admin-cancel-warning">
                Cancelling restores every order item to inventory exactly once.
              </p>
            )}

            <form onSubmit={handleStatusUpdate}>
              <label className="admin-status-select">
                New status
                <select
                  value={nextStatus}
                  disabled={statusLoading}
                  onChange={(event) =>
                    setNextStatus(event.target.value as OrderStatus)
                  }
                >
                  {allowedNextStatuses(statusOrder.status).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              {statusError && (
                <p className="admin-form-error" role="alert">
                  {statusError}
                </p>
              )}
              <div className="admin-confirm-actions">
                <button
                  type="button"
                  className="admin-cancel-button"
                  onClick={() => setStatusOrder(null)}
                  disabled={statusLoading}
                >
                  Go back
                </button>
                <button
                  type="submit"
                  className={
                    nextStatus === 'CANCELLED'
                      ? 'admin-confirm-delete'
                      : 'admin-save-button'
                  }
                  disabled={statusLoading}
                >
                  {statusLoading ? 'Updating...' : `Set ${nextStatus}`}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default AdminOrders;
