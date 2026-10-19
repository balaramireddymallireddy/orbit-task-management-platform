import { Link } from 'react-router-dom';
import LegalPage from '../../components/marketing/LegalPage.jsx';

const UPDATED = '19 October 2026';

export default function DPAPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Data Processing Agreement"
      updated={UPDATED}
      intro="This Data Processing Agreement (DPA) applies when Orbit processes personal data on behalf of a customer in the course of providing the Service."
    >
      <h2>1. Scope and parties</h2>
      <p>
        This DPA forms part of, and is subject to, our <Link to="/terms">Terms &amp; Conditions</Link>{' '}
        and is entered into between the customer (&quot;Customer&quot;, the <strong>controller</strong>)
        and <strong>[Company legal name]</strong> (&quot;Orbit&quot;, the <strong>processor</strong>).
        It applies to the processing of personal data that Orbit carries out on the Customer&apos;s
        behalf through the Service. Where the Customer is itself a processor, the Customer warrants
        that it has the controller&apos;s authority to appoint Orbit as a sub-processor.
      </p>

      <h2>2. Definitions</h2>
      <p>
        &quot;Personal Data&quot;, &quot;Processing&quot;, &quot;Controller&quot;, &quot;Processor&quot;,
        &quot;Data Subject&quot; and &quot;Supervisory Authority&quot; have the meanings given in the
        EU/UK GDPR. &quot;Services&quot; means the Orbit task-management service.
      </p>

      <h2>3. Details of processing</h2>
      <ul>
        <li><strong>Subject matter</strong> — provision of the Services.</li>
        <li><strong>Duration</strong> — the term of the Customer&apos;s subscription or use of the Services, plus the deletion/return period below.</li>
        <li><strong>Nature and purpose</strong> — hosting, storing, transmitting, displaying and organising Customer content; providing authentication, collaboration, search, reporting and notifications; maintaining security and backups.</li>
        <li><strong>Categories of Personal Data</strong> — account data (name, email, hashed password, preferences) and the content the Customer and its users create (workspaces, projects, tasks, comments, labels, activity).</li>
        <li><strong>Categories of Data Subjects</strong> — the Customer&apos;s employees, contractors and invited users.</li>
        <li><strong>Sensitive data</strong> — the Customer is responsible for not submitting special-category data unless it has a lawful basis and appropriate safeguards.</li>
      </ul>

      <h2>4. Orbit&apos;s obligations as processor</h2>
      <ul>
        <li>Process Personal Data only on the Customer&apos;s documented instructions, including for international transfers, unless required by law (in which case we will inform the Customer unless legally prohibited).</li>
        <li>Ensure that personnel authorised to process the data are bound by confidentiality.</li>
        <li>Implement appropriate technical and organisational security measures (see our <Link to="/security">Security</Link> page).</li>
        <li>Assist the Customer in responding to Data Subject requests.</li>
        <li>Assist the Customer with security, breach notification, impact assessments and prior consultations.</li>
        <li>Delete or return Personal Data at the end of the provision of Services (see section 8).</li>
        <li>Make available information necessary to demonstrate compliance and allow for audits as described in section 7.</li>
      </ul>

      <h2>5. Sub-processors</h2>
      <p>
        The Customer authorises Orbit to engage sub-processors to support the Services. Categories
        include cloud hosting and database providers, transactional email providers, and infrastructure
        and error-monitoring providers. We:
      </p>
      <ul>
        <li>impose data protection obligations on sub-processors that are no less protective than this DPA;</li>
        <li>remain liable to the Customer for the performance of our sub-processors; and</li>
        <li>will give the Customer notice of intended changes and a chance to object, and will work with the Customer to resolve an objection in good faith.</li>
      </ul>

      <h2>6. International transfers</h2>
      <p>
        Where Personal Data is transferred outside the EEA or UK to a country without an adequacy
        decision, we rely on appropriate safeguards such as the European Commission&apos;s Standard
        Contractual Clauses and, where applicable, the EU-US Data Privacy Framework, and will provide
        details on request.
      </p>

      <h2>7. Audit and information</h2>
      <p>
        We will make available the information reasonably necessary to demonstrate compliance with this
        DPA. Where required, we will allow for and contribute to audits and inspections carried out by
        the Customer or its mandated auditor, subject to reasonable notice, confidentiality and not
        disrupting the Service.
      </p>

      <h2>8. Return or deletion of data</h2>
      <p>
        On termination or expiry of the Services, we will delete or return Personal Data at the
        Customer&apos;s choice, except where law requires us to retain it. Any data may persist in
        backups for the period described in our <Link to="/privacy">Privacy Policy</Link> before being
        overwritten.
      </p>

      <h2>9. Personal data breaches</h2>
      <p>
        We will notify the Customer without undue delay after becoming aware of a Personal Data breach
        affecting Personal Data we process on the Customer&apos;s behalf, and will provide information
        reasonably required for the Customer to meet its own obligations, including the nature of the
        breach, likely consequences and measures taken.
      </p>

      <h2>10. Liability and governing law</h2>
      <p>
        Each party&apos;s liability under this DPA is subject to the limitations and exclusions set out
        in our <Link to="/terms">Terms &amp; Conditions</Link>. This DPA is governed by the same law as
        the Terms, without prejudice to mandatory data protection law that applies to either party.
      </p>

      <h2>11. Contact</h2>
      <p>
        To execute a signed DPA or ask questions, email{' '}
        <a href="mailto:privacy@orbit.app">privacy@orbit.app</a>.
      </p>
    </LegalPage>
  );
}
