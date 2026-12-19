import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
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
  UserRound,
  ReceiptText,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAccessibleModal } from '../hooks/useAccessibleModal';
import {
  getAdminCustomer,
  getAdminCustomers,
  type AdminCustomer,
  type AdminCustomerDetail,
  type AdminCustomerStats,
} from '../services/api';
import './AdminCustomers.css';

const formatCurrency = (value: number) =>
  value.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  });

const formatDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Never';

const dateValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

function CustomerStat({
  label,
  value,
  icon,
  accent,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent: 'purple' | 'blue' | 'green' | 'orange';
}) {
  return (
    <article className={`admin-stat-card accent-${accent}`}>
      <div className="admin-stat-icon">{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function AdminCustomers() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [stats, setStats] = useState<AdminCustomerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [activity, setActivity] = useState('all');
  const today = new Date();
  const defaultStart = new Date(today);
  defaultStart.setDate(today.getDate() - 29);
  const [startDate, setStartDate] = useState(dateValue(defaultStart));
  const [endDate, setEndDate] = useState(dateValue(today));
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedCustomer, setSelectedCustomer] =
    useState<AdminCustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError('');

      getAdminCustomers(token, {
        search,
        activity,
        startDate,
        endDate,
        sortBy,
        sortOrder,
        page,
        pageSize: 12,
      })
        .then((result) => {
          if (cancelled) return;
          setCustomers(result.customers);
          setStats(result.stats);
          setTotal(result.pagination.total);
          setTotalPages(result.pagination.totalPages);
        })
        .catch((reason) => {
          if (!cancelled) {
            setError(
              reason instanceof Error
                ? reason.message
                : 'Unable to load customers.'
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
    activity,
    startDate,
    endDate,
    sortBy,
    sortOrder,
    page,
    reloadKey,
  ]);

  const {
    modalRef: customerModalRef,
    captureTrigger: captureCustomerTrigger,
    clearTrigger: clearCustomerTrigger,
  } = useAccessibleModal({
    isOpen: selectedCustomer !== null,
    onClose: () => setSelectedCustomer(null),
    initialFocusSelector: '.admin-modal-close:not([disabled])',
  });

  const openCustomer = async (customer: AdminCustomer) => {
    if (!token || selectedCustomer || detailLoading) return;
    captureCustomerTrigger();
    setDetailLoading(true);
    setError('');
    try {
      setSelectedCustomer(await getAdminCustomer(token, customer.id));
    } catch (reason) {
      clearCustomerTrigger();
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to load customer details.'
      );
    } finally {
      setDetailLoading(false);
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
            className="admin-nav-item"
            onClick={() => setMobileNavOpen(false)}
          >
            <ShoppingCart size={18} />
            <span>Orders</span>
          </Link>
          <Link
            to="/admin/customers"
            className="admin-nav-item active"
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
          <section className="admin-heading admin-customer-heading">
            <div>
              <span>COMMUNITY</span>
              <h1>Customer directory</h1>
              <p>Understand your customer base and order activity.</p>
            </div>
          </section>

          {stats && (
            <section className="admin-stats-grid admin-customer-stats">
              <CustomerStat
                label="Registered customers"
                value={stats.totalCustomers.toLocaleString('en-IN')}
                icon={<Users size={20} />}
                accent="purple"
              />
              <CustomerStat
                label="New in selected range"
                value={stats.newCustomers.toLocaleString('en-IN')}
                icon={<UserRound size={20} />}
                accent="blue"
              />
              <CustomerStat
                label="Customers with orders"
                value={stats.customersWithOrders.toLocaleString('en-IN')}
                icon={<ReceiptText size={20} />}
                accent="green"
              />
              <CustomerStat
                label="Never ordered"
                value={stats.customersWithoutOrders.toLocaleString('en-IN')}
                icon={<Users size={20} />}
                accent="orange"
              />
              <CustomerStat
                label="Average order value"
                value={formatCurrency(stats.averageOrderValue)}
                icon={<ShoppingCart size={20} />}
                accent="purple"
              />
            </section>
          )}

          <section className="admin-panel admin-customers-panel">
            <div className="admin-customer-toolbar">
              <label className="admin-customer-search">
                <Search size={16} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name or email..."
                  aria-label="Search customers"
                />
              </label>
              <select
                value={activity}
                onChange={(event) => {
                  setActivity(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter customer activity"
              >
                <option value="all">All activity</option>
                <option value="ordered">Has placed an order</option>
                <option value="never_ordered">Never ordered</option>
              </select>
              <label className="admin-customer-date">
                <span>Joined after</span>
                <input
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Registration start date"
                />
              </label>
              <label className="admin-customer-date">
                <span>Joined before</span>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Registration end date"
                />
              </label>
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(event) => {
                  const [nextBy, nextOrder] = event.target.value.split(':');
                  setSortBy(nextBy);
                  setSortOrder(nextOrder as 'asc' | 'desc');
                  setPage(1);
                }}
                aria-label="Sort customers"
              >
                <option value="createdAt:desc">Newest first</option>
                <option value="createdAt:asc">Oldest first</option>
                <option value="name:asc">Name A-Z</option>
                <option value="name:desc">Name Z-A</option>
                <option value="orderCount:desc">Most orders</option>
                <option value="orderCount:asc">Fewest orders</option>
                <option value="spending:desc">Highest spending</option>
                <option value="spending:asc">Lowest spending</option>
              </select>
            </div>

            {loading ? (
              <div className="admin-loading" role="status">
                <div className="admin-loader" />
                Loading customers...
              </div>
            ) : error ? (
              <div className="admin-error" role="alert">
                <AlertTriangle size={20} />
                <div>
                  <strong>Unable to load customers</strong>
                  <p>{error}</p>
                </div>
                <button onClick={() => setReloadKey((current) => current + 1)}>
                  Retry
                </button>
              </div>
            ) : customers.length === 0 ? (
              <div className="admin-empty">
                <Users size={24} />
                <strong>No customers found</strong>
                <p>Try changing the search or filters.</p>
              </div>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-customer-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Registered</th>
                        <th>Orders</th>
                        <th>Total spending</th>
                        <th>Latest order</th>
                        <th>Role</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((customer) => (
                        <tr key={customer.id}>
                          <td data-label="Customer">
                            <div className="admin-customer-identity">
                              <span>
                                {customer.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div>
                                <strong>{customer.name}</strong>
                                <small>{customer.email}</small>
                              </div>
                            </div>
                          </td>
                          <td data-label="Registered">
                            {formatDate(customer.createdAt)}
                          </td>
                          <td data-label="Orders">{customer.totalOrders}</td>
                          <td data-label="Total spending">
                            {formatCurrency(customer.totalSpending)}
                          </td>
                          <td data-label="Latest order">
                            {formatDate(customer.latestOrderDate)}
                          </td>
                          <td data-label="Role">
                            <span className="admin-customer-role">
                              {customer.role}
                            </span>
                          </td>
                          <td className="admin-customer-actions">
                            <button
                              className="admin-view-button"
                              onClick={() => openCustomer(customer)}
                            >
                              View profile
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="admin-pagination">
                  <span>
                    {total} customer{total === 1 ? '' : 's'} · Page {page} of{' '}
                    {totalPages}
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

          <p className="admin-customer-privacy">
            Customer passwords, authentication tokens, and account secrets are
            never included in these responses. Account activation controls are
            unavailable because the current schema has no account-status field.
          </p>
        </div>
      </main>

      {detailLoading && (
        <div
          className="admin-modal-backdrop"
          role="status"
          aria-live="polite"
          aria-busy="true"
          aria-label="Loading customer profile"
        >
          <div className="admin-loading admin-detail-loading">
            <div className="admin-loader" />
          </div>
        </div>
      )}

      {selectedCustomer && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedCustomer(null);
          }}
        >
          <section
            ref={customerModalRef}
            className="admin-customer-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-detail-title"
            aria-describedby="customer-detail-subtitle"
            tabIndex={-1}
          >
            <button
              className="admin-modal-close"
              aria-label="Close customer profile"
              onClick={() => setSelectedCustomer(null)}
            >
              <X size={18} />
            </button>
            <span className="admin-modal-eyebrow">CUSTOMER PROFILE</span>
            <h2 id="customer-detail-title">{selectedCustomer.name}</h2>
            <p id="customer-detail-subtitle" className="admin-customer-modal-email">
              {selectedCustomer.email} · {selectedCustomer.role}
            </p>

            <div className="admin-customer-profile-stats">
              <div>
                <span>Joined</span>
                <strong>{formatDate(selectedCustomer.createdAt)}</strong>
              </div>
              <div>
                <span>All orders</span>
                <strong>{selectedCustomer.totalOrders}</strong>
              </div>
              <div>
                <span>Non-cancelled spending</span>
                <strong>{formatCurrency(selectedCustomer.totalSpending)}</strong>
              </div>
            </div>

            <div className="admin-customer-history-heading">
              <h3>Recent order history</h3>
              <span>Last 10 orders</span>
            </div>
            {selectedCustomer.recentOrders.length === 0 ? (
              <div className="admin-empty admin-customer-empty">
                This customer has not placed any orders.
              </div>
            ) : (
              <div className="admin-customer-order-list">
                {selectedCustomer.recentOrders.map((order) => (
                  <article key={order.id} className="admin-customer-order">
                    <div className="admin-customer-order-top">
                      <div>
                        <strong>#{order.orderNumber}</strong>
                        <small>{formatDate(order.createdAt)}</small>
                      </div>
                      <span className={`admin-status ${order.status.toLowerCase()}`}>
                        {order.status}
                      </span>
                    </div>
                    <div className="admin-customer-order-products">
                      {order.items.map((item) => (
                        <span key={item.id}>
                          {item.productName} × {item.quantity}
                        </span>
                      ))}
                    </div>
                    <div className="admin-customer-order-bottom">
                      <strong>{formatCurrency(order.total)}</strong>
                      <button
                        onClick={() => {
                          setSelectedCustomer(null);
                          navigate(`/admin/orders?orderId=${order.id}`);
                        }}
                      >
                        View order details
                        <ChevronRight size={14} />
                      </button>
                    </div>
                    <details className="admin-delivery-details">
                      <summary>Delivery information</summary>
                      <p>
                        {order.delivery.name} · {order.delivery.phone}
                      </p>
                      <p>
                        {[
                          order.delivery.address,
                          order.delivery.city,
                          order.delivery.state,
                          order.delivery.pincode,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default AdminCustomers;
