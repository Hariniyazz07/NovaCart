import { Link, useLocation } from 'react-router-dom';
import {
  ShieldCheck,
  Truck,
  RefreshCcw,
  FileText,
  Mail,
  Store,
} from 'lucide-react';
import './InfoPage.css';

const pageContent: Record<string, {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  sections: { heading: string; body: string }[];
}> = {
  '/about': {
    title: 'About NovaCart',
    subtitle: 'A smarter way to explore everyday essentials.',
    icon: <Store />,
    sections: [
      {
        heading: 'Who We Are',
        body: 'NovaCart is a demonstration e-commerce platform developed as a college project. It showcases a modern online shopping experience with product discovery, customer accounts, shopping carts, order management and simulated payments.',
      },
      {
        heading: 'Our Purpose',
        body: 'Our goal is to demonstrate how modern frontend and backend technologies — including React, TypeScript, Express, Prisma ORM, TiDB Cloud, and Razorpay Test Mode — work together to create a complete e-commerce experience.',
      },
      {
        heading: 'Demo Notice',
        body: 'NovaCart is an educational demonstration project, not an operating retail business. Products, orders, customer activity and payments are used strictly for demonstration purposes.',
      },
    ],
  },
  '/contact': {
    title: 'Contact Us',
    subtitle: "We're here to help with your demo experience.",
    icon: <Mail />,
    sections: [
      {
        heading: 'Demo Support',
        body: 'For questions about this college project or its demonstration, please contact the project team through your college project coordinator.',
      },
      {
        heading: 'No Live Contact Form',
        body: 'Because NovaCart is an educational project without commercial support infrastructure, there is no live email dispatch or contact form backend on this site.',
      },
      {
        heading: 'Project Information',
        body: 'NovaCart is an educational project. It does not operate a physical store, phone line, or real commercial customer support desk, and it does not guarantee product fulfilment.',
      },
      {
        heading: 'Important',
        body: 'Please do not submit real payment information, identity documents or sensitive personal details through this demonstration website.',
      },
    ],
  },
  '/privacy-policy': {
    title: 'Privacy Policy',
    subtitle: 'Understanding data in our demonstration platform.',
    icon: <ShieldCheck />,
    sections: [
      {
        heading: 'Information We Use',
        body: 'The demonstration may process account details, hashed login credentials, cart contents and sample order details to demonstrate e-commerce functionality.',
      },
      {
        heading: 'How Information Is Used',
        body: 'Information is used solely to operate and demonstrate registration, JWT authentication, shopping cart synchronization, order history and role-based administrative features.',
      },
      {
        heading: 'Payments',
        body: 'Payments are simulated using Razorpay Test Mode. Do not enter real card details, banking credentials or UPI PINs.',
      },
      {
        heading: 'Data and Security',
        body: 'Passwords are hashed with bcryptjs and never returned in API responses. However, as an educational project, this website should not be used to store sensitive personal or financial information.',
      },
    ],
  },
  '/terms': {
    title: 'Terms & Conditions',
    subtitle: 'Rules for using the NovaCart demo website.',
    icon: <FileText />,
    sections: [
      {
        heading: 'Educational Use',
        body: 'NovaCart is provided exclusively as a college project demonstration. It is not a commercial shopping service.',
      },
      {
        heading: 'Products and Pricing',
        body: 'Product listings, prices, stock quantities, ratings and descriptions are sample demonstration data. They are not offers to sell real products.',
      },
      {
        heading: 'Orders and Payments',
        body: 'Orders and payments are simulated in Razorpay Test Mode. No actual purchase, delivery or real-money transaction is intended.',
      },
      {
        heading: 'Acceptable Use',
        body: 'Users must not attempt to disrupt the platform, access accounts without permission or misuse demonstration data.',
      },
    ],
  },
  '/shipping-policy': {
    title: 'Shipping Policy',
    subtitle: 'How delivery works in our demonstration.',
    icon: <Truck />,
    sections: [
      {
        heading: 'Demo Orders Only',
        body: 'NovaCart does not dispatch, ship, or deliver physical products. Orders are created only to demonstrate the e-commerce ordering workflow.',
      },
      {
        heading: 'Delivery Tracking',
        body: 'Any order status (such as Confirmed, Shipped, or Delivered) or delivery address shown in the website is demonstration data and does not represent a real shipment.',
      },
      {
        heading: 'Shipping Charges',
        body: 'Any shipping fees displayed during checkout (such as ₹99 below ₹4,999 and free demo delivery above ₹4,999) are sample calculation rules used for demonstration.',
      },
    ],
  },
  '/refund-policy': {
    title: 'Cancellation & Refund Policy',
    subtitle: 'Important information about simulated transactions.',
    icon: <RefreshCcw />,
    sections: [
      {
        heading: 'Order Cancellation',
        body: 'Orders created on NovaCart are demonstration records. Unpaid pending demo orders can be cancelled by an administrator in the dashboard to demonstrate inventory restoration.',
      },
      {
        heading: 'Test Payments',
        body: 'Payments are processed exclusively in Razorpay Test Mode. Test transactions do not transfer real money and do not create real refunds.',
      },
      {
        heading: 'Refunds',
        body: 'No actual refund or financial settlement is processed or available through this educational project.',
      },
      {
        heading: 'Need Help?',
        body: 'For questions during a project demonstration, contact the project team through your college project coordinator.',
      },
    ],
  },
};

const infoNavLinks = [
  { path: '/about', label: 'About Us' },
  { path: '/contact', label: 'Contact Us' },
  { path: '/privacy-policy', label: 'Privacy Policy' },
  { path: '/terms', label: 'Terms & Conditions' },
  { path: '/shipping-policy', label: 'Shipping Policy' },
  { path: '/refund-policy', label: 'Cancellation & Refunds' },
];

export default function InfoPage() {
  const location = useLocation();
  const page = pageContent[location.pathname];

  if (!page) {
    return (
      <main id="main-content" className="info-page">
        <div className="info-hero">
          <span className="info-eyebrow">404 NOT FOUND</span>
          <h1>Page not found<span>.</span></h1>
          <Link to="/" className="info-back-link">Return to NovaCart</Link>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="info-page">
      <div className="info-hero">
        <div className="info-icon">{page.icon}</div>
        <span className="info-eyebrow">NOVACART INFORMATION</span>
        <h1>{page.title}<span>.</span></h1>
        <p>{page.subtitle}</p>
        <div className="info-meta">
          <span>Educational Demonstration</span>
          <span>·</span>
          <span>Razorpay Test Mode Only</span>
        </div>
      </div>

      <nav className="info-subnav" aria-label="Information pages">
        {infoNavLinks.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`info-subnav-link ${
              location.pathname === item.path ? 'active' : ''
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="info-content">
        {page.sections.map((section, index) => (
          <section className="info-section" key={section.heading}>
            <span className="info-number">
              {String(index + 1).padStart(2, '0')}
            </span>
            <div>
              <h2>{section.heading}</h2>
              <p>{section.body}</p>
            </div>
          </section>
        ))}

        <div className="info-notice">
          <strong>Educational Project Notice</strong>
          <p>
            NovaCart is a college project demonstration, not a real commercial business.
            Payments run solely in Razorpay Test Mode, no real money is collected, and
            no physical products are shipped or delivered.
          </p>
        </div>

        <Link to="/" className="info-back-link">
          ← Back to Home
        </Link>
      </div>
    </main>
  );
}
