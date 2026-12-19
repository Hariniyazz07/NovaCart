
export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
  originalPrice: number;
  rating: number;
  reviews: number;
  stock: number;
  image: string;
  badge?: string;
  description: string;
}

export const products: Product[] = [
  {
    id: 1,
    name: "Studio Wireless Headphones",
    category: "Electronics",
    price: 2499,
    originalPrice: 3999,
    rating: 4.8,
    reviews: 124,
    stock: 25,
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600",
    badge: "BESTSELLER",
    description: "Premium wireless audio with immersive sound."
  },
  {
    id: 2,
    name: "Smartwatch Pro",
    category: "Electronics",
    price: 3999,
    originalPrice: 5499,
    rating: 4.6,
    reviews: 89,
    stock: 28,
    image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600",
    badge: "POPULAR",
    description: "A modern smartwatch for your everyday life."
  },
  {
    id: 3,
    name: "UltraBook Laptop",
    category: "Electronics",
    price: 52999,
    originalPrice: 59999,
    rating: 4.9,
    reviews: 56,
    stock: 10,
    image: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=600",
    description: "Powerful performance in a sleek design."
  },
  {
    id: 4,
    name: "Urban Street Sneakers",
    category: "Fashion",
    price: 2999,
    originalPrice: 4499,
    rating: 4.7,
    reviews: 210,
    stock: 19,
    image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600",
    badge: "TRENDING",
    description: "Everyday comfort with a bold streetwear look."
  },
  {
    id: 5,
    name: "Classic Leather Backpack",
    category: "Accessories",
    price: 1499,
    originalPrice: 2199,
    rating: 4.5,
    reviews: 76,
    stock: 15,
    image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600",
    description: "A stylish companion for work and travel."
  },
  {
    id: 6,
    name: "Minimalist Wristwatch",
    category: "Accessories",
    price: 1899,
    originalPrice: 2799,
    rating: 4.6,
    reviews: 103,
    stock: 12,
    image: "https://images.unsplash.com/photo-1524805444758-089113d48a6d?w=600",
    description: "Timeless design with a minimalist finish."
  },
  {
    id: 7,
    name: "Premium Desk Lamp",
    category: "Lifestyle",
    price: 1299,
    originalPrice: 1799,
    rating: 4.4,
    reviews: 48,
    stock: 20,
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=600",
    description: "Bring a warm atmosphere to your workspace."
  },
  {
    id: 8,
    name: "Portable Bluetooth Speaker",
    category: "Lifestyle",
    price: 2199,
    originalPrice: 2999,
    rating: 4.7,
    reviews: 92,
    stock: 38,
    image: "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=600",
    description: "Compact design with powerful sound."
  }
];
