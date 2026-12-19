import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  Users,
  X,
  Minus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createAdminProduct,
  deleteAdminProduct,
  getAdminProducts,
  updateAdminProduct,
  type AdminProduct,
  type AdminProductInput,
} from '../services/api';
import './AdminProducts.css';

const emptyForm: AdminProductInput = {
  name: '',
  description: '',
  price: 0,
  originalPrice: null,
  category: '',
  imageUrl: '',
  stock: 0,
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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

function AdminProducts() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [stockStatus, setStockStatus] = useState('all');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<AdminProduct | null>(null);
  const [form, setForm] = useState<AdminProductInput>(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteProduct, setDeleteProduct] =
    useState<AdminProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [stockDrafts, setStockDrafts] = useState<Record<number, string>>({});
  const formModalRef = useRef<HTMLElement | null>(null);
  const deleteModalRef = useRef<HTMLElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasModalOpenRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      setLoading(true);
      setError('');

      getAdminProducts(token, {
        search,
        category,
        stockStatus,
        sortBy,
        sortOrder,
        page,
        pageSize: 12,
      })
        .then((result) => {
          if (cancelled) return;
          setProducts(result.products);
          setCategories(result.categories);
          setTotal(result.pagination.total);
          setTotalPages(result.pagination.totalPages);
        })
        .catch((reason) => {
          if (!cancelled) {
            setError(
              reason instanceof Error
                ? reason.message
                : 'Unable to load products.'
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
  }, [token, search, category, stockStatus, sortBy, sortOrder, page, reloadKey]);

  useEffect(() => {
    if (!success) return;
    const timeout = window.setTimeout(() => setSuccess(''), 3000);
    return () => window.clearTimeout(timeout);
  }, [success]);

  const productCategories = useMemo(
    () =>
      ['All', ...Array.from(new Set([...categories, 'Electronics', 'Fashion', 'Accessories', 'Lifestyle']))],
    [categories]
  );

  const captureTrigger = () => {
    lastTriggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  };

  const openCreate = () => {
    captureTrigger();
    setEditingProduct(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (product: AdminProduct) => {
    captureTrigger();
    setEditingProduct(product);
    setForm({
      name: product.name,
      description: product.description,
      price: Number(product.price),
      originalPrice:
        product.originalPrice === null
          ? null
          : Number(product.originalPrice),
      category: product.category,
      imageUrl: product.imageUrl,
      stock: product.stock,
    });
    setFormError('');
    setFormOpen(true);
  };

  const openDelete = (product: AdminProduct) => {
    captureTrigger();
    setDeleteProduct(product);
  };

  const isDeleteOpen = deleteProduct !== null;

  useEffect(() => {
    const isAnyModalOpen = formOpen || isDeleteOpen;

    if (isAnyModalOpen) {
      wasModalOpenRef.current = true;
      const modal = formOpen ? formModalRef.current : deleteModalRef.current;
      if (modal) {
        const preferredTarget = formOpen
          ? modal.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])')
          : modal.querySelector<HTMLElement>('.admin-cancel-button:not([disabled])');
        const fallbackTarget = modal.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
        (preferredTarget ?? fallbackTarget ?? modal).focus();
      }
      return;
    }

    if (wasModalOpenRef.current) {
      wasModalOpenRef.current = false;
      const trigger = lastTriggerRef.current;
      lastTriggerRef.current = null;
      if (trigger && trigger.isConnected) {
        trigger.focus();
      }
    }
  }, [formOpen, isDeleteOpen]);

  useEffect(() => {
    if (!formOpen && !isDeleteOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (formOpen && !saving) setFormOpen(false);
        if (isDeleteOpen && !deleting) setDeleteProduct(null);
        return;
      }

      if (event.key !== 'Tab') return;
      const modal = formOpen ? formModalRef.current : deleteModalRef.current;
      if (!modal) return;

      const focusables = Array.from(
        modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((element) => element.getClientRects().length > 0);

      if (focusables.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (!modal.contains(active) || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!modal.contains(active) || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [formOpen, isDeleteOpen, saving, deleting]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return;

    if (
      form.originalPrice !== null &&
      form.originalPrice !== undefined &&
      form.originalPrice <= form.price
    ) {
      setFormError('Original price must be greater than the selling price (or leave blank).');
      return;
    }

    setFormError('');
    setSaving(true);

    try {
      if (editingProduct) {
        await updateAdminProduct(token, editingProduct.id, form);
        setSuccess('Product updated successfully.');
      } else {
        await createAdminProduct(token, form);
        setSuccess('Product created successfully.');
      }
      setFormOpen(false);
      setEditingProduct(null);
      setPage(1);
      setReloadKey((current) => current + 1);
    } catch (reason) {
      setFormError(
        reason instanceof Error
          ? reason.message
          : 'Unable to save the product.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!token || !deleteProduct) return;
    setDeleting(true);
    setFormError('');

    try {
      await deleteAdminProduct(token, deleteProduct.id);
      setSuccess('Product deleted successfully.');
      setDeleteProduct(null);
      setReloadKey((current) => current + 1);
    } catch (reason) {
      setDeleteProduct(null);
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to delete the product.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const adjustStock = async (product: AdminProduct, nextStock: number) => {
    if (!token || !Number.isInteger(nextStock) || nextStock < 0) {
      setError('Stock must be a whole number of zero or more.');
      return;
    }

    try {
      await updateAdminProduct(token, product.id, { stock: nextStock });
      setStockDrafts((current) => {
        const copy = { ...current };
        delete copy[product.id];
        return copy;
      });
      setSuccess(`Stock updated for ${product.name}.`);
      setReloadKey((current) => current + 1);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to update stock.'
      );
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
            className="admin-nav-item active"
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
          <section className="admin-heading admin-product-heading">
            <div>
              <span>CATALOGUE</span>
              <h1>Product management</h1>
              <p>{total} products in the NovaCart database.</p>
            </div>
            <button className="admin-add-button" onClick={openCreate}>
              <Plus size={17} />
              Add product
            </button>
          </section>

          {success && (
            <div className="admin-success" role="status">
              {success}
            </div>
          )}

          <section className="admin-panel admin-products-panel">
            <div className="admin-product-toolbar">
              <label className="admin-product-search">
                <Search size={16} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search products..."
                  aria-label="Search products"
                />
              </label>

              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by category"
              >
                {productCategories.map((item) => (
                  <option key={item} value={item}>
                    {item === 'All' ? 'All categories' : item}
                  </option>
                ))}
              </select>

              <select
                value={stockStatus}
                onChange={(event) => {
                  setStockStatus(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by stock status"
              >
                <option value="all">All stock</option>
                <option value="in">In stock</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
              </select>

              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(event) => {
                  const [nextSortBy, nextSortOrder] =
                    event.target.value.split(':');
                  setSortBy(nextSortBy);
                  setSortOrder(nextSortOrder as 'asc' | 'desc');
                  setPage(1);
                }}
                aria-label="Sort products"
              >
                <option value="createdAt:desc">Newest first</option>
                <option value="createdAt:asc">Oldest first</option>
                <option value="name:asc">Name A-Z</option>
                <option value="name:desc">Name Z-A</option>
                <option value="price:asc">Price low-high</option>
                <option value="price:desc">Price high-low</option>
                <option value="stock:asc">Stock low-high</option>
                <option value="stock:desc">Stock high-low</option>
              </select>
            </div>

            {loading ? (
              <div className="admin-loading" role="status">
                <div className="admin-loader" />
                Loading products...
              </div>
            ) : error ? (
              <div className="admin-error" role="alert">
                <AlertTriangle size={20} />
                <div>
                  <strong>Unable to load products</strong>
                  <p>{error}</p>
                </div>
                <button onClick={() => setReloadKey((current) => current + 1)}>
                  Retry
                </button>
              </div>
            ) : products.length === 0 ? (
              <div className="admin-empty">
                <Package size={24} />
                <strong>No products found</strong>
                <p>Try changing your filters or add a new product.</p>
              </div>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-product-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>ID</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Stock</th>
                        <th>Created</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((product) => {
                        const stockDraft =
                          stockDrafts[product.id]?.trim() ??
                          String(product.stock);
                        const stockStatusClass =
                          product.stock === 0
                            ? 'out'
                            : product.stock < 10
                              ? 'low'
                              : 'in';

                        return (
                          <tr key={product.id}>
                            <td data-label="Product">
                              <div className="admin-product-name">
                                {product.imageUrl ? (
                                  <img src={product.imageUrl} alt="" />
                                ) : (
                                  <div className="admin-product-placeholder">
                                    <Package size={17} />
                                  </div>
                                )}
                                <div>
                                  <strong>{product.name}</strong>
                                  <small>{product.description.slice(0, 45)}...</small>
                                </div>
                              </div>
                            </td>
                            <td data-label="ID">#{product.id}</td>
                            <td data-label="Category">{product.category}</td>
                            <td data-label="Price">
                              {formatCurrency(product.price)}
                            </td>
                            <td data-label="Stock">
                              <div className="admin-stock-control">
                                <button
                                  aria-label={`Decrease ${product.name} stock`}
                                  onClick={() =>
                                    adjustStock(
                                      product,
                                      Math.max(0, product.stock - 1)
                                    )
                                  }
                                >
                                  <Minus size={12} />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={stockDraft}
                                  onChange={(event) =>
                                    setStockDrafts((current) => ({
                                      ...current,
                                      [product.id]: event.target.value,
                                    }))
                                  }
                                  onBlur={(event) => {
                                    const raw = event.target.value.trim();
                                    const nextValue = raw === '' ? NaN : Number(raw);
                                    if (nextValue === product.stock) {
                                      setStockDrafts((current) => {
                                        const copy = { ...current };
                                        delete copy[product.id];
                                        return copy;
                                      });
                                      return;
                                    }
                                    adjustStock(product, nextValue);
                                  }}
                                  aria-label={`${product.name} stock`}
                                />
                                <button
                                  aria-label={`Increase ${product.name} stock`}
                                  onClick={() =>
                                    adjustStock(product, product.stock + 1)
                                  }
                                >
                                  <Plus size={12} />
                                </button>
                                <span className={`admin-stock-status ${stockStatusClass}`}>
                                  {product.stock === 0
                                    ? 'Out'
                                    : product.stock < 10
                                      ? 'Low'
                                      : 'In'}
                                </span>
                              </div>
                            </td>
                            <td data-label="Created">
                              {formatDate(product.createdAt)}
                            </td>
                            <td className="admin-product-actions">
                              <button
                                className="admin-edit-button"
                                onClick={() => openEdit(product)}
                                aria-label={`Edit ${product.name}`}
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                className="admin-delete-button"
                                onClick={() => openDelete(product)}
                                aria-label={`Delete ${product.name}`}
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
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

      {formOpen && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !saving) setFormOpen(false);
          }}
        >
          <section
            ref={formModalRef}
            className="admin-product-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-form-title"
            tabIndex={-1}
          >
            <button
              className="admin-modal-close"
              aria-label="Close product form"
              onClick={() => setFormOpen(false)}
            >
              <X size={18} />
            </button>

            <span className="admin-modal-eyebrow">
              {editingProduct ? 'EDIT PRODUCT' : 'NEW PRODUCT'}
            </span>
            <h2 id="product-form-title">
              {editingProduct ? 'Update product' : 'Create product'}
            </h2>

            <form className="admin-product-form" onSubmit={handleSubmit}>
              <div className="admin-form-grid">
                <label>
                  Product name
                  <input
                    value={form.name}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    minLength={2}
                    maxLength={120}
                    required
                  />
                </label>

                <label>
                  Category
                  <input
                    list="admin-category-options"
                    value={form.category}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        category: event.target.value,
                      }))
                    }
                    minLength={2}
                    maxLength={50}
                    required
                  />
                  <datalist id="admin-category-options">
                    {productCategories
                      .filter((item) => item !== 'All')
                      .map((item) => (
                        <option key={item} value={item} />
                      ))}
                  </datalist>
                </label>

                <label>
                  Price
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.price || ''}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        price: Number(event.target.value),
                      }))
                    }
                    required
                  />
                </label>

                <label>
                  Original price
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.originalPrice ?? ''}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        originalPrice: event.target.value
                          ? Number(event.target.value)
                          : null,
                      }))
                    }
                  />
                </label>

                <label>
                  Stock quantity
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.stock}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        stock: Number(event.target.value),
                      }))
                    }
                    required
                  />
                </label>

                <label className="admin-form-wide">
                  Image URL
                  <input
                    type="url"
                    value={form.imageUrl}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        imageUrl: event.target.value,
                      }))
                    }
                    placeholder="https://example.com/product.jpg"
                    required
                  />
                </label>

                <label className="admin-form-wide">
                  Description
                  <textarea
                    value={form.description}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        description: event.target.value,
                      }))
                    }
                    minLength={5}
                    maxLength={5000}
                    required
                  />
                </label>
              </div>

              {form.imageUrl && (
                <div className="admin-image-preview">
                  <img
                    src={form.imageUrl}
                    alt="Product preview"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                  <span>Image preview</span>
                </div>
              )}

              {formError && (
                <p className="admin-form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="admin-form-actions">
                <button
                  type="button"
                  className="admin-cancel-button"
                  onClick={() => setFormOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-save-button"
                  disabled={saving}
                >
                  {saving
                    ? 'Saving...'
                    : editingProduct
                      ? 'Save changes'
                      : 'Create product'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteProduct && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !deleting) setDeleteProduct(null);
          }}
        >
          <section
            ref={deleteModalRef}
            className="admin-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-product-title"
            tabIndex={-1}
          >
            <button
              className="admin-modal-close"
              aria-label="Close delete confirmation"
              onClick={() => setDeleteProduct(null)}
            >
              <X size={18} />
            </button>
            <div className="admin-confirm-icon">
              <Trash2 size={20} />
            </div>
            <h2 id="delete-product-title">Delete product?</h2>
            <p>
              <strong>{deleteProduct.name}</strong> will be removed from the
              database if it has no order history.
            </p>
            {deleting && <p>Checking relationships...</p>}
            <div className="admin-confirm-actions">
              <button
                className="admin-cancel-button"
                onClick={() => setDeleteProduct(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                className="admin-confirm-delete"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? 'Deleting...' : 'Delete product'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default AdminProducts;
