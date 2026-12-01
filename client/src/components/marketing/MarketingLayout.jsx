import SiteHeader from './SiteHeader.jsx';
import SiteFooter from './SiteFooter.jsx';
import ConsentBanner from './ConsentBanner.jsx';

export default function MarketingLayout({ children }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-brand-50/50 dark:bg-ink-950">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <ConsentBanner />
    </div>
  );
}
