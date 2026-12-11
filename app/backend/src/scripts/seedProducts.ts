import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const products = [
  {
    name: "Wireless Headphones",
    category: "Electronics",
    price: 2499,
    originalPrice: 3499,
    stock: 25,
    rating: 4.5,
    imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85",
    description: "Premium wireless headphones with noise cancellation."
  },
  {
    name: "Smart Watch",
    category: "Electronics",
    price: 1999,
    originalPrice: 2999,
    stock: 28,
    rating: 4.3,
    imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",
    description: "Modern smartwatch with fitness and health tracking."
  },
  {
    name: "Running Shoes",
    category: "Fashion",
    price: 1799,
    originalPrice: 2499,
    stock: 19,
    rating: 4.6,
    imageUrl: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",
    description: "Comfortable lightweight shoes for everyday running."
  },
  {
    name: "Travel Backpack",
    category: "Accessories",
    price: 1299,
    originalPrice: 1899,
    stock: 15,
    rating: 4.2,
    imageUrl: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",
    description: "Spacious backpack suitable for travel and college."
  },
  {
    name: "Bluetooth Speaker",
    category: "Electronics",
    price: 999,
    originalPrice: 1499,
    stock: 38,
    rating: 4.4,
    imageUrl: "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=900&q=85",
    description: "Portable Bluetooth speaker with rich sound."
  }
];

async function main() {
  console.log("Starting NovaCart product import...");

  for (const product of products) {
    const existing = await prisma.product.findFirst({
      where: { name: product.name }
    });

    if (existing) {
      await prisma.product.update({
        where: { id: existing.id },
        data: {
          category: product.category,
          price: product.price,
          originalPrice: product.originalPrice,
          rating: product.rating,
          imageUrl: product.imageUrl,
          description: product.description
        }
      });

      console.log(`Updated: ${product.name} (existing stock preserved)`);
    } else {
      await prisma.product.create({
        data: product
      });

      console.log(`Created: ${product.name} (stock: ${product.stock})`);
    }
  }

  console.log("Product import completed.");
}

main()
  .catch((error) => {
    console.error("Product import failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
