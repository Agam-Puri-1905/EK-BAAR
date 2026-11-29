import Layout from '../components/Layout';

export default function Tracker() {
  return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <h1 className="text-2xl font-bold text-primary mb-4">Deadline Tracker</h1>
        <p className="text-muted">
          Track the legal 15-day deadline for each submitted claim. See which claims are on time,
          overdue, or escalated. Generate bank complaint and RBI Ombudsman drafts for delayed
          claims.
        </p>
      </div>
    </Layout>
  );
}
