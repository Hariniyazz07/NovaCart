import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Users,
  X,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getAdminDashboard,
  type AdminDashboardData,
  type AdminDashboardRecentOrder,
} from '../services/api';
import './Admin.css';

const formatCurrency = (value: number) =>
  value.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const toDateInputValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

function StatCard({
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

function SalesChart({
  sales,
}: {
  sales: AdminDashboardData['sales'];
}) {
  if (sales.length === 0) {
    return <div className="admin-empty">No sales in this date range.</div>;
  }

  const width = 760;
  const height = 260;
  const padding = { top: 18, right: 18, bottom: 42, left: 58 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const maxRevenue = Math.max(...sales.map((point) => point.revenue), 1);
  const maxOrders = Math.max(...sales.map((point) => point.orders), 1);

  const points = sales.map((point, index) => {
    const x =
      sales.length === 1
        ? padding.left + chartWidth / 2
        : padding.left + (index / (sales.length - 1)) * chartWidth;
    const y =
      padding.top +
      chartHeight -
      (point.revenue / maxRevenue) * chartHeight;
    return { x, y, point };
  });

  const line = points
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
  const area = `${line} L ${points.at(-1)?.x ?? padding.left} ${
    padding.top + chartHeight
  } L ${points[0]?.x ?? padding.left} ${padding.top + chartHeight} Z`;
  const labelIndexes = Array.from(
    new Set([0, Math.floor((sales.length - 1) / 2), sales.length - 1])
  );

  return (
    <div className="admin-chart-wrap">
      <svg
        className="admin-sales-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Revenue and orders over time"
      >
        <defs>
          <linearGradient id="adminArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3, 4].map((lineIndex) => {
          const y = padding.top + (lineIndex / 4) * chartHeight;
          const value = maxRevenue - (lineIndex / 4) * maxRevenue;
          return (
            <g key={lineIndex}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#292936"
                strokeWidth="1"
              />
              <text x={padding.left - 12} y={y + 4} textAnchor="end">
                {formatCurrency(value)}
              </text>
            </g>
          );
        })}

        {points.map(({ x, point }, index) => {
          const barWidth = Math.min(22, chartWidth / Math.max(sales.length, 1) / 3);
          const barHeight =
            (point.orders / maxOrders) * chartHeight * 0.45;
          return (
            <rect
              key={`bar-${index}`}
              x={x - barWidth / 2}
              y={padding.top + chartHeight - barHeight}
              width={barWidth}
              height={barHeight}
              rx="3"
              fill="#38bdf8"
              opacity="0.22"
            >
              <title>
                {point.orders} order{point.orders === 1 ? '' : 's'}
              </title>
            </rect>
          );
        })}

        <path d={area} fill="url(#adminArea)" />
        <path
          d={line}
          fill="none"
          stroke="#a78bfa"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map(({ x, y, point }, index) => (
          <circle key={`point-${index}`} cx={x} cy={y} r="4" fill="#c4b5fd">
            <title>
              {formatDate(`${point.date}T00:00:00`)}: {formatCurrency(point.revenue)}
            </title>
          </circle>
        ))}

        {labelIndexes.map((index) => {
          const point = points[index];
          if (!point) return null;
          return (
            <text
              key={`label-${index}`}
              x={point.x}
              y={height - 12}
              textAnchor="middle"
            >
              {new Date(`${point.point.date}T00:00:00`).toLocaleDateString(
                'en-IN',
                { day: '2-digit', month: 'short' }
              )}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

function Admin() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [dashboardState, setDashboardState] = useState<{
    key: string;
    data: AdminDashboardData | null;
    error: string;
  }>({ key: '', data: null, error: '' });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] =
    useState<AdminDashboardRecentOrder | null>(null);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const today = new Date();
  const defaultStart = new Date(today);
  defaultStart.setDate(today.getDate() - 29);

  const [startDate, setStartDate] = useState(
    toDateInputValue(defaultStart)
  );
  const [endDate, setEndDate] = useState(toDateInputValue(today));

  const requestKey = `${token ?? ''}|${startDate}|${endDate}|${lowStockThreshold}|${reloadKey}`;

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    getAdminDashboard(token, startDate, endDate, lowStockThreshold)
      .then((data) => {
        if (!cancelled) {
          setDashboardState({ key: requestKey, data, error: '' });
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setDashboardState({
            key: requestKey,
            data: null,
            error:
              reason instanceof Error
                ? reason.message
                : 'Unable to load dashboard analytics.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, startDate, endDate, lowStockThreshold, reloadKey, requestKey]);

  const loading = Boolean(token) && dashboardState.key !== requestKey;
  const dashboard = dashboardState.key === requestKey ? dashboardState.data : null;
  const error = dashboardState.key === requestKey ? dashboardState.error : '';

  const filteredRecentOrders = useMemo(() => {
    if (!dashboard) return [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return dashboard.recentOrders;

    return dashboard.recentOrders.filter((order) =>
      [order.id, order.customerName, order.status]
        .join(' ')
        .toLowerCase()
        .includes(query)
    );
  }, [dashboard, searchQuery]);

  useEffect(() => {
    if (!selectedOrder && !notificationsOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedOrder(null);
        setNotificationsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedOrder, notificationsOpen]);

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
            className="admin-nav-item active"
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
          <Link
            to="/"
            className="admin-nav-item"
            onClick={() => setMobileNavOpen(false)}
          >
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

          <div className="admin-search">
            <Search size={17} />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search recent orders..."
              aria-label="Search recent orders"
            />
          </div>

          <div className="admin-profile-actions">
            <button
              type="button"
              className="admin-notification-button"
              aria-label="Low stock notifications"
              aria-expanded={notificationsOpen}
              aria-controls="admin-notifications-panel"
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              <Bell size={19} />
              {dashboard && dashboard.cards.lowStockProducts > 0 && (
                <span>{dashboard.cards.lowStockProducts}</span>
              )}
            </button>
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

          {notificationsOpen && (
            <div id="admin-notifications-panel" className="admin-notifications-panel">
              <strong>Low stock alerts</strong>
              {dashboard?.lowStockProducts.length ? (
                dashboard.lowStockProducts.slice(0, 5).map((product) => (
                  <div key={product.id}>
                    <span>{product.name}</span>
                    <small>{product.stock} left</small>
                  </div>
                ))
              ) : (
                <p>All products are above the low-stock threshold.</p>
              )}
            </div>
          )}
        </header>

        <div className="admin-content">
          <section className="admin-heading">
            <div>
              <span>OVERVIEW</span>
              <h1>
                Good {today.getHours() < 12 ? 'morning' : today.getHours() < 17 ? 'afternoon' : 'evening'},{' '}
                {user?.name?.split(' ')[0] ?? 'Admin'}.
              </h1>
              <p>Here is what is happening across NovaCart.</p>
            </div>

            <div className="admin-date-controls">
              <label>
                <CalendarDays size={15} />
                <input
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  aria-label="Start date"
                />
              </label>
              <span>to</span>
              <label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  aria-label="End date"
                />
              </label>
            </div>
          </section>

          {loading ? (
            <div className="admin-loading" role="status">
              <div className="admin-loader" />
              Loading dashboard data...
            </div>
          ) : error ? (
            <div className="admin-error" role="alert">
              <AlertTriangle size={20} />
              <div>
                <strong>Unable to load dashboard</strong>
                <p>{error}</p>
              </div>
              <button
                onClick={() => setReloadKey((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          ) : dashboard ? (
            <>
              {(dashboard.cards.paidCancelledOrders ?? 0) > 0 && (
                <section className="admin-error" role="alert">
                  <AlertTriangle size={20} />
                  <div>
                    <strong>
                      {dashboard.cards.paidCancelledOrders}{' '}
                      {dashboard.cards.paidCancelledOrders === 1 ? 'order' : 'orders'} paid after cancellation
                    </strong>
                    <p>
                      These orders remain <strong>CANCELLED</strong> (stock was not deducted) while Razorpay shows{' '}
                      <strong>CAPTURED</strong>. They are excluded from completed sales revenue — review manually in the Razorpay Dashboard.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/admin/orders?status=PAID_CANCELLED')}
                  >
                    Review orders
                  </button>
                </section>
              )}

              <section className="admin-stats-grid">
                <StatCard
                  label="Total revenue"
                  value={formatCurrency(dashboard.cards.totalRevenue)}
                  icon={<TrendingIcon />}
                  accent="purple"
                />
                <StatCard
                  label="Total orders"
                  value={dashboard.cards.totalOrders.toLocaleString('en-IN')}
                  icon={<ShoppingBag size={20} />}
                  accent="blue"
                />
                <StatCard
                  label="Total customers"
                  value={dashboard.cards.totalCustomers.toLocaleString('en-IN')}
                  icon={<Users size={20} />}
                  accent="green"
                />
                <StatCard
                  label="Total products"
                  value={dashboard.cards.totalProducts.toLocaleString('en-IN')}
                  icon={<Package size={20} />}
                  accent="orange"
                />
                <StatCard
                  label="Pending orders"
                  value={dashboard.cards.pendingOrders.toLocaleString('en-IN')}
                  icon={<ShoppingCart size={20} />}
                  accent="blue"
                />
                <StatCard
                  label="Low stock"
                  value={dashboard.cards.lowStockProducts.toLocaleString('en-IN')}
                  icon={<AlertTriangle size={20} />}
                  accent="orange"
                />
              </section>

              <section className="admin-analytics-grid">
                <article className="admin-panel admin-sales-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <span>PERFORMANCE</span>
                      <h2>Sales analytics</h2>
                    </div>
                    <div className="admin-chart-legend">
                      <span><i className="revenue" />Revenue</span>
                      <span><i className="orders" />Orders</span>
                    </div>
                  </div>
                  <SalesChart sales={dashboard.sales} />
                </article>

                <article className="admin-panel admin-best-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <span>RANKING</span>
                      <h2>Best-selling products</h2>
                    </div>
                  </div>
                  {dashboard.bestSellingProducts.length ? (
                    <div className="admin-best-list">
                      {dashboard.bestSellingProducts.map((product, index) => (
                        <div className="admin-best-row" key={product.productId}>
                          <span className="admin-rank">{index + 1}</span>
                          <div>
                            <strong>{product.name}</strong>
                            <small>{product.quantity} sold</small>
                          </div>
                          <ChevronRight size={16} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="admin-empty">No completed sales in this range.</div>
                  )}
                </article>
              </section>

              <section className="admin-bottom-grid">
                <article className="admin-panel admin-recent-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <span>ACTIVITY</span>
                      <h2>Recent orders</h2>
                    </div>
                  </div>
                  {filteredRecentOrders.length ? (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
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
                          {filteredRecentOrders.map((order) => (
                            <tr key={order.numericId}>
                              <td data-label="Order">#{order.id}</td>
                              <td data-label="Customer">{order.customerName}</td>
                              <td data-label="Date">{formatDate(order.date)}</td>
                              <td data-label="Total">{formatCurrency(order.total)}</td>
                              <td data-label="Payment">
                                <span
                                  className={`admin-payment ${
                                    order.paymentStatus
                                      ? order.paymentStatus.toLowerCase()
                                      : ''
                                  }`}
                                >
                                  {order.paymentStatus ?? 'Legacy'}
                                </span>
                              </td>
                              <td data-label="Status">
                                <span className={`admin-status ${order.status.toLowerCase()}`}>
                                  {order.status}
                                </span>
                              </td>
                              <td>
                                <button
                                  className="admin-view-button"
                                  onClick={() => setSelectedOrder(order)}
                                >
                                  View
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="admin-empty">No matching recent orders.</div>
                  )}
                </article>

                <article className="admin-panel admin-low-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <span>INVENTORY</span>
                      <h2>Low-stock alerts</h2>
                    </div>
                    <label className="admin-threshold">
                      Below
                      <select
                        value={lowStockThreshold}
                        onChange={(event) =>
                          setLowStockThreshold(Number(event.target.value))
                        }
                      >
                        {[5, 10, 15, 20].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {dashboard.lowStockProducts.length ? (
                    <div className="admin-low-list">
                      {dashboard.lowStockProducts.map((product) => (
                        <div className="admin-low-row" key={product.id}>
                          {product.imageUrl ? (
                            <img src={product.imageUrl} alt="" />
                          ) : (
                            <div className="admin-low-placeholder">
                              <Package size={17} />
                            </div>
                          )}
                          <div>
                            <strong>{product.name}</strong>
                            <small>{formatCurrency(product.price)}</small>
                          </div>
                          <span className={product.stock === 0 ? 'zero' : ''}>
                            {product.stock} left
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="admin-empty">
                      No products below {lowStockThreshold} units.
                    </div>
                  )}
                </article>
              </section>
            </>
          ) : null}
        </div>
      </main>

      {selectedOrder && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedOrder(null);
          }}
        >
          <section
            className="admin-order-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-order-title"
          >
            <button
              className="admin-modal-close"
              aria-label="Close order preview"
              onClick={() => setSelectedOrder(null)}
            >
              <X size={18} />
            </button>
            <span className="admin-modal-eyebrow">ORDER PREVIEW</span>
            <h2 id="admin-order-title">#{selectedOrder.id}</h2>
            <dl>
              <div>
                <dt>Customer</dt>
                <dd>{selectedOrder.customerName}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>{formatDate(selectedOrder.date)}</dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>{formatCurrency(selectedOrder.total)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={`admin-status ${selectedOrder.status.toLowerCase()}`}>
                    {selectedOrder.status}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  <span
                    className={`admin-payment ${
                      selectedOrder.paymentStatus
                        ? selectedOrder.paymentStatus.toLowerCase()
                        : ''
                    }`}
                  >
                    {selectedOrder.paymentStatus
                      ? `${selectedOrder.paymentStatus} (Razorpay Test Mode)`
                      : 'No payment record (legacy order)'}
                  </span>
                </dd>
              </div>
            </dl>
            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <Link
                to={`/admin/orders?orderId=${selectedOrder.numericId}`}
                className="admin-save-button"
                onClick={() => setSelectedOrder(null)}
              >
                Open full order details
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function TrendingIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 14L7.5 9.5L10.5 12.5L17 6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 6H17V10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default Admin;
