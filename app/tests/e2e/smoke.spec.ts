
import { test, expect } from '@playwright/test';

const API = 'http://localhost:5000/api';

test.describe('NovaCart API smoke tests', () => {
  test('backend health endpoint works', async ({ request }) => {
    const response = await request.get(`${API}/health`);
    expect(response.status()).toBe(200);
  });

  test('products endpoint works', async ({ request }) => {
    const response = await request.get(`${API}/products`);
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.data)).toBe(true);
  });

  test('cart rejects unauthenticated users', async ({ request }) => {
    const response = await request.get(`${API}/cart`);
    expect(response.status()).toBe(401);
  });

  test('orders rejects unauthenticated users', async ({ request }) => {
    const response = await request.get(`${API}/orders`);
    expect(response.status()).toBe(401);
  });

  test('admin dashboard rejects unauthenticated users', async ({ request }) => {
    const response = await request.get(`${API}/admin/dashboard`);
    expect(response.status()).toBe(401);
  });
});

test.describe('NovaCart frontend tests', () => {
  test('homepage opens', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('header.navbar')).toBeVisible();
  });

  test('login page opens', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  });

  test('registration page opens', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  });
});
