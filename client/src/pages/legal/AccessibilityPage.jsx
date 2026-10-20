import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '20 October 2026';

export default function AccessibilityPage() {
  return (
    <LegalPage
      eyebrow="Trust"
      title="Accessibility Statement"
      updated={UPDATED}
      intro="Orbit aims to be usable by everyone, including people who use assistive technology or need keyboard-only navigation."
    >
      <h2>1. Our target</h2>
      <p>
        We design and build against the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA.
        This statement describes where the current build stands and how to tell us about barriers.
      </p>

      <h2>2. What we have implemented</h2>
      <ul>
        <li>Semantic landmarks and headings, with a skip link to the main content.</li>
        <li>Keyboard-operable navigation, dialogs, drawers, tabs and the Kanban board, including a keyboard drag sensor.</li>
        <li>Visible focus styles and labelled form controls; icon-only buttons carry accessible names.</li>
        <li>Status and priority are conveyed with text, not colour alone.</li>
        <li>Light and dark themes, with the chosen theme persisted on the device.</li>
        <li>Reduced-motion handling for non-essential animation.</li>
      </ul>

      <h2>3. Known limitations</h2>
      <ul>
        <li>Drag-and-drop on the board is optimised for pointer input; keyboard users can move a task with the keyboard sensor, but the interaction is less direct than for pointer users.</li>
        <li>Charts on the dashboard present visual summaries; the same figures are available as text counts and through the CSV export.</li>
        <li>Some legacy panels use small secondary text that may be harder to read at high zoom levels.</li>
        <li>We have not yet commissioned an independent audit against WCAG 2.1 AA.</li>
      </ul>

      <h2>4. Feedback</h2>
      <p>
        If you meet a barrier, email <a href="mailto:accessibility@orbit.app">accessibility@orbit.app</a>{' '}
        with the page, what you were trying to do and the assistive technology you use. We aim to
        acknowledge reports within five working days and to agree a reasonable timeframe for a fix.
      </p>

      <h2>5. Related policies</h2>
      <p>
        See our <Link to="/security">Security</Link> page for how we protect the service, and our{' '}
        <Link to="/privacy">Privacy Policy</Link> for how we handle personal data.
      </p>
    </LegalPage>
  );
}
