
import type { Product } from '../data/products';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'CUSTOMER' | 'ADMIN';
}

interface AuthResponse {
  status: string;
  message: string;
  token: string;
  user: AuthUser;
}

interface DatabaseProduct {
  id: number;
  name: string;
  description: string;
  price: number | string;
  originalPrice: number | string | null;
  imageUrl: string;
  category: string;
  stock: number;
  rating: number | string;
}

interface ProductsResponse {
  status: string;
  count: number;
  data: DatabaseProduct[];
}

interface DatabaseCart {
  id: number;
  items: {
    id: number;
    productId: number;
    quantity: number;
    product: DatabaseProduct;
  }[];
}

export interface ApiCartItem extends Product {
  quantity: number;
}

function mapProduct(product: DatabaseProduct): Product {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    price: Number(product.price),
    originalPrice: Number(product.originalPrice ?? product.price),
    rating: Number(product.rating),
    reviews: 0,
    stock: Number(product.stock ?? 0),
    image: product.imageUrl,
    description: product.description,
  };
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function readError(
  response: Response,
  notifyOnUnauthorized = false
): Promise<string> {
  if (notifyOnUnauthorized && response.status === 401 && unauthorizedHandler) {
    unauthorizedHandler();
  }
  try {
    const result = await response.json();
    return result.message || 'Something went wrong.';
  } catch {
    return 'Something went wrong. Please try again.';
  }
}

export interface AdminDashboardSale {
  date: string;
  revenue: number;
  orders: number;
}

export interface AdminDashboardRecentOrder {
  id: string;
  numericId: number;
  customerName: string;
  date: string;
  total: number;
  status: string;
  paymentStatus: string | null;
}

export interface AdminDashboardProduct {
  productId: number;
  name: string;
  quantity: number;
}

export interface AdminLowStockProduct {
  id: number;
  name: string;
  stock: number;
  imageUrl: string;
  price: number;
}

export interface AdminDashboardData {
  cards: {
    totalRevenue: number;
    totalOrders: number;
    totalCustomers: number;
    totalProducts: number;
    pendingOrders: number;
    paidCancelledOrders?: number;
    lowStockProducts: number;
    lowStockThreshold: number;
  };
  sales: AdminDashboardSale[];
  recentOrders: AdminDashboardRecentOrder[];
  paidCancelledList?: AdminDashboardRecentOrder[];
  bestSellingProducts: AdminDashboardProduct[];
  lowStockProducts: AdminLowStockProduct[];
}

export async function getAdminDashboard(
  token: string,
  startDate?: string,
  endDate?: string,
  lowStockThreshold = 10
): Promise<AdminDashboardData> {
  const params = new URLSearchParams({
    lowStockThreshold: String(lowStockThreshold),
  });

  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const response = await fetch(
    `${API_BASE_URL}/admin/dashboard?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = await response.json();
  return result.data as AdminDashboardData;
}

export interface AdminProduct {
  id: number;
  name: string;
  description: string;
  price: number | string;
  originalPrice: number | string | null;
  imageUrl: string;
  category: string;
  stock: number;
  rating: number | string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductInput {
  name: string;
  description: string;
  price: number;
  originalPrice?: number | null;
  category: string;
  imageUrl: string;
  stock: number;
}

export interface AdminProductList {
  products: AdminProduct[];
  categories: string[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export async function getAdminProducts(
  token: string,
  options: {
    search?: string;
    category?: string;
    stockStatus?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<AdminProductList> {
  const params = new URLSearchParams();
  Object.entries(options).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  });

  const response = await fetch(
    `${API_BASE_URL}/admin/products?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = await response.json();
  return {
    products: result.data as AdminProduct[],
    categories: result.categories as string[],
    pagination: result.pagination,
  };
}

async function adminProductRequest(
  token: string,
  path: string,
  options: RequestInit
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/admin/products${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  return response.json();
}

export async function createAdminProduct(
  token: string,
  product: AdminProductInput
): Promise<AdminProduct> {
  const result = await adminProductRequest(token, '', {
    method: 'POST',
    body: JSON.stringify(product),
  }) as { data: AdminProduct };
  return result.data;
}

export async function updateAdminProduct(
  token: string,
  productId: number,
  product: Partial<AdminProductInput>
): Promise<AdminProduct> {
  const result = await adminProductRequest(token, `/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(product),
  }) as { data: AdminProduct };
  return result.data;
}

export async function deleteAdminProduct(
  token: string,
  productId: number
): Promise<void> {
  await adminProductRequest(token, `/${productId}`, {
    method: 'DELETE',
  });
}

export interface AdminOrderItem {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  price: number | string;
  product?: {
    id: number;
    name: string;
    imageUrl: string;
    category: string;
  };
}

export interface AdminOrder {
  id: number;
  orderNumber: string;
  customerName: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  subtotal?: number | string;
  deliveryFee?: number | string;
  total: number | string;
  status: 'PENDING' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  createdAt: string;
  updatedAt?: string;
  items?: AdminOrderItem[];
  payment?: {
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    status: string;
    amount?: number | string;
    currency: string;
    paidAt: string | null;
    failureCode: string | null;
    failureDescription: string | null;
  } | null;
}

export interface AdminOrderList {
  orders: AdminOrder[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

async function adminOrderRequest(
  token: string,
  path: string,
  options: RequestInit = {}
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/admin/orders${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  return response.json();
}

export async function getAdminOrders(
  token: string,
  options: {
    search?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<AdminOrderList> {
  const params = new URLSearchParams();
  Object.entries(options).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  });

  const response = await fetch(
    `${API_BASE_URL}/admin/orders?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = await response.json();
  return {
    orders: result.data as AdminOrder[],
    pagination: result.pagination,
  };
}

export async function getAdminOrder(
  token: string,
  orderId: number
): Promise<AdminOrder> {
  const result = await adminOrderRequest(token, `/${orderId}`) as {
    data: AdminOrder;
  };
  return result.data;
}

export async function updateAdminOrderStatus(
  token: string,
  orderId: number,
  status: AdminOrder['status']
): Promise<AdminOrder> {
  const result = await adminOrderRequest(token, `/${orderId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }) as { data: AdminOrder };
  return result.data;
}

export interface AdminCustomer {
  id: number;
  name: string;
  email: string;
  role: 'CUSTOMER';
  createdAt: string;
  totalOrders: number;
  totalSpending: number;
  latestOrderDate: string | null;
}

export interface AdminCustomerStats {
  totalCustomers: number;
  newCustomers: number;
  customersWithOrders: number;
  customersWithoutOrders: number;
  averageOrderValue: number;
}

export interface AdminCustomerList {
  customers: AdminCustomer[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  stats: AdminCustomerStats;
}

export interface AdminCustomerDetail extends AdminCustomer {
  recentOrders: Array<{
    id: number;
    orderNumber: string;
    total: number;
    status: AdminOrder['status'];
    createdAt: string;
    delivery: {
      name: string;
      email: string;
      phone: string;
      address: string;
      city: string;
      state: string;
      pincode: string;
    };
    items: Array<{
      id: number;
      productName: string;
      quantity: number;
      price: number;
    }>;
  }>;
}

async function adminCustomerRequest(
  token: string,
  path: string
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/admin/customers${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  return response.json();
}

export async function getAdminCustomers(
  token: string,
  options: {
    search?: string;
    activity?: string;
    startDate?: string;
    endDate?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<AdminCustomerList> {
  const params = new URLSearchParams();
  Object.entries(options).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  });

  const response = await fetch(
    `${API_BASE_URL}/admin/customers?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = await response.json();
  return {
    customers: result.data as AdminCustomer[],
    pagination: result.pagination,
    stats: result.stats as AdminCustomerStats,
  };
}

export async function getAdminCustomer(
  token: string,
  customerId: number
): Promise<AdminCustomerDetail> {
  const result = await adminCustomerRequest(
    token,
    `/${customerId}`
  ) as { data: AdminCustomerDetail };
  return result.data;
}

export async function getProducts(): Promise<Product[]> {
  const response = await fetch(`${API_BASE_URL}/products`);

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const result: ProductsResponse = await response.json();
  return result.data.map(mapProduct);
}

export async function getProductById(productId: number): Promise<Product> {
  const response = await fetch(`${API_BASE_URL}/products/${productId}`);

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const result = (await response.json()) as { data: DatabaseProduct };
  return mapProduct(result.data);
}

export async function getCurrentUser(token: string): Promise<AuthUser> {
  const response = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = (await response.json()) as { data: AuthUser };
  return result.data;
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return response.json();
}

export async function loginUser(
  email: string,
  password: string
): Promise<AuthResponse> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return response.json();
}

async function cartRequest(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<DatabaseCart | null> {
  const response = await fetch(`${API_BASE_URL}/cart${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  const result = await response.json();
  return result.data ?? null;
}

function mapCart(cart: DatabaseCart | null): ApiCartItem[] {
  if (!cart) return [];

  return cart.items.map((item) => ({
    ...mapProduct(item.product),
    quantity: item.quantity,
  }));
}

export async function getUserCart(token: string): Promise<ApiCartItem[]> {
  const cart = await cartRequest('/', token);
  return mapCart(cart);
}

export async function addCartItem(
  token: string,
  productId: number,
  quantity = 1
): Promise<ApiCartItem[]> {
  const cart = await cartRequest('/items', token, {
    method: 'POST',
    body: JSON.stringify({ productId, quantity }),
  });

  return mapCart(cart);
}

export async function updateCartItem(
  token: string,
  productId: number,
  quantity: number
): Promise<ApiCartItem[]> {
  const cart = await cartRequest(`/items/${productId}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  });

  return mapCart(cart);
}

export async function removeCartItem(
  token: string,
  productId: number
): Promise<ApiCartItem[]> {
  const cart = await cartRequest(`/items/${productId}`, token, {
    method: 'DELETE',
  });

  return mapCart(cart);
}

export async function clearUserCart(token: string): Promise<void> {
  await cartRequest('/', token, { method: 'DELETE' });
}

export interface DeliveryDetails {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

interface DatabaseOrderItem {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  price: number | string;
  product: DatabaseProduct;
}

interface DatabaseOrder {
  id: number;
  orderNumber: string;
  subtotal: number | string;
  deliveryFee: number | string;
  total: number | string;
  status: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  createdAt: string;
  items: DatabaseOrderItem[];
  payment?: {
    status: string;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    currency: string;
    paidAt: string | null;
    failureCode: string | null;
    failureDescription: string | null;
  } | null;
}

export interface ApiOrder {
  id: string;
  items: ApiCartItem[];
  deliveryDetails: DeliveryDetails;
  subtotal: number;
  deliveryFee: number;
  total: number;
  date: string;
  status: string;
  paymentStatus: string | null;
  paymentProvider: string | null;
  paymentId: string | null;
  razorpayOrderId: string | null;
  paidAt: string | null;
  paymentFailure: string | null;
}

function mapOrder(order: DatabaseOrder): ApiOrder {
  return {
    id: order.orderNumber,
    items: order.items.map((item) => ({
      ...mapProduct(item.product),
      id: item.productId,
      name: item.productName,
      price: Number(item.price),
      quantity: item.quantity,
    })),
    deliveryDetails: {
      name: order.customerName,
      email: order.email,
      phone: order.phone,
      address: order.address,
      city: order.city,
      state: order.state,
      pincode: order.pincode,
    },
    subtotal: Number(order.subtotal),
    deliveryFee: Number(order.deliveryFee),
    total: Number(order.total),
    date: order.createdAt,
    status: order.status,
    paymentStatus: order.payment?.status ?? null,
    paymentProvider: order.payment?.razorpayOrderId ? 'RAZORPAY' : null,
    paymentId: order.payment?.razorpayPaymentId ?? null,
    razorpayOrderId: order.payment?.razorpayOrderId ?? null,
    paidAt: order.payment?.paidAt ?? null,
    paymentFailure: order.payment?.failureDescription ?? null,
  };
}

async function orderRequest(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/orders${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await readError(response, true), response.status);
  }

  return response.json();
}

export interface RazorpayOrderSession {
  keyId: string;
  razorpayOrderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
  expiresAt: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  items: Array<{ name: string; quantity: number; price: number }>;
}

interface PaymentApiResponse<T> {
  status: string;
  message?: string;
  data?: T;
}

async function paymentRequest<T = unknown>(
  token: string,
  path: string,
  options: RequestInit = {}
): Promise<PaymentApiResponse<T>> {
  const response = await fetch(`${API_BASE_URL}/payments${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  if (!response.ok) throw new Error(await readError(response, true));
  return response.json() as Promise<PaymentApiResponse<T>>;
}

export async function createRazorpayOrder(
  token: string,
  deliveryDetails: DeliveryDetails
): Promise<RazorpayOrderSession> {
  const result = await paymentRequest<RazorpayOrderSession>(token, '/order', {
    method: 'POST',
    body: JSON.stringify(deliveryDetails),
  });
  if (!result.data) throw new Error('Unable to start payment.');
  return result.data;
}

export async function verifyRazorpayPayment(
  token: string,
  payment: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }
): Promise<ApiOrder> {
  const result = await paymentRequest<DatabaseOrder>(token, '/verify', {
    method: 'POST',
    body: JSON.stringify(payment),
  });
  if (!result.data) {
    throw new Error(result.message || 'Payment is still processing. Check your order status shortly.');
  }
  return mapOrder(result.data);
}

export interface UserPaymentStatus {
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string | null;
  paymentProvider: string | null;
  paymentId: string | null;
  failureDescription: string | null;
}

export async function getUserPaymentStatus(
  token: string,
  orderNumber: string
): Promise<UserPaymentStatus> {
  const result = await paymentRequest<UserPaymentStatus>(
    token,
    `/${encodeURIComponent(orderNumber)}/status`
  );
  if (!result.data) throw new Error('Unable to fetch payment status.');
  return result.data;
}

export async function syncUserPaymentStatus(
  token: string,
  orderNumber: string
): Promise<UserPaymentStatus> {
  const result = await paymentRequest<UserPaymentStatus>(
    token,
    `/${encodeURIComponent(orderNumber)}/sync`,
    { method: 'POST' }
  );
  if (!result.data) throw new Error('Unable to sync payment status.');
  return result.data;
}

export async function getUserOrders(
  token: string
): Promise<ApiOrder[]> {
  const result = await orderRequest('/', token) as {
    data: DatabaseOrder[];
  };

  return result.data.map(mapOrder);
}
