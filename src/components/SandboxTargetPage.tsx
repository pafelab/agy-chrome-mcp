import { useState } from 'react';

export interface SandboxInvoice {
  id: string;
  customer: string;
  plan: string;
  amount: string;
  status: 'Paid' | 'Pending' | 'Draft';
}

interface SandboxTargetPageProps {
  currentPath: '/invoices' | '/customers' | '/webhooks';
  onNavigatePath: (path: '/invoices' | '/customers' | '/webhooks') => void;
  invoices: SandboxInvoice[];
  onCreateInvoice: (customerEmail: string, plan: string, amount: string) => void;
  onSyncBilling: () => void;
}

export function SandboxTargetPage({
  currentPath,
  onNavigatePath,
  invoices,
  onCreateInvoice,
  onSyncBilling,
}: SandboxTargetPageProps) {
  const [customerEmail, setCustomerEmail] = useState('');
  const [plan, setPlan] = useState('Enterprise');
  const [amount, setAmount] = useState('2400');
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customerEmail.trim();
    if (!trimmed) {
      setNotice('Please enter a customer email address.');
      return;
    }
    onCreateInvoice(trimmed, plan, amount || '2400');
    setNotice(`Invoice queued for ${trimmed} ($${amount})`);
    setCustomerEmail('');
  };

  return (
    <div className="bg-[#0E131D] text-slate-200 min-h-[470px] p-5 space-y-5">
      {/* Target App Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <div className="font-display text-sm font-semibold text-slate-100">
            Acorn Cloud Billing
          </div>
          <div className="text-xs text-slate-400">
            Sandbox target web page for live CDP DOM &amp; Network actions
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
          {(
            [
              { path: '/invoices', label: 'Invoices', id: 'nav-invoices' },
              { path: '/customers', label: 'Customers', id: 'nav-customers' },
              { path: '/webhooks', label: 'Webhooks', id: 'nav-webhooks' },
            ] as const
          ).map((tab) => (
            <a
              key={tab.path}
              id={tab.id}
              href={`#${tab.path}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigatePath(tab.path);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                currentPath === tab.path
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </a>
          ))}
        </div>
      </div>

      {currentPath === '/invoices' && (
        <div className="space-y-5">
          {/* Interactive Invoice Form */}
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="customer-email" className="block text-xs font-medium text-slate-400 mb-1">
                Customer Email
              </label>
              <input
                id="customer-email"
                name="customerEmail"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="billing@northstar.io"
                className="w-full rounded-md border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="billing-plan" className="block text-xs font-medium text-slate-400 mb-1">
                Plan Tier
              </label>
              <select
                id="billing-plan"
                name="plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="Starter">Starter</option>
                <option value="Growth">Growth</option>
                <option value="Enterprise">Enterprise</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="invoice-amount" className="block text-xs font-medium text-slate-400 mb-1">
                USD
              </label>
              <input
                id="invoice-amount"
                name="amount"
                type="text"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                id="create-invoice-btn"
                type="submit"
                className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                Create
              </button>
            </div>
          </form>

          {notice && (
            <div className="text-xs text-emerald-400 font-medium">{notice}</div>
          )}

          {/* Invoice Data Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Recent Invoices</span>
              <button
                id="sync-billing-btn"
                type="button"
                onClick={onSyncBilling}
                className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Fetch Latest API
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3 font-medium">ID</th>
                    <th className="py-2 px-3 font-medium">Customer</th>
                    <th className="py-2 px-3 font-medium">Plan</th>
                    <th className="py-2 px-3 font-medium text-right">Amount</th>
                    <th className="py-2 px-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-800/40">
                      <td className="py-2 px-2.5 font-mono tabular-nums text-slate-300 whitespace-nowrap">{inv.id}</td>
                      <td className="py-2 px-2.5 text-slate-200 whitespace-nowrap">{inv.customer}</td>
                      <td className="py-2 px-2.5 text-slate-400 whitespace-nowrap">{inv.plan}</td>
                      <td className="py-2 px-2.5 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                        ${inv.amount}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-medium whitespace-nowrap ${
                          inv.status === 'Paid'
                            ? 'text-emerald-400'
                            : inv.status === 'Pending'
                              ? 'text-amber-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {inv.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {currentPath === '/customers' && (
        <div className="space-y-4">
          <div className="text-xs text-slate-400">
            Active enterprise billing accounts synced via <code className="text-slate-300">/api/v2/customers</code>.
          </div>
          <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg">
            {[
              { name: 'Northstar Robotics', email: 'billing@northstar.io', seats: 42 },
              { name: 'Helios Telemetry', email: 'finance@helios.dev', seats: 18 },
              { name: 'Kestrel Logistics', email: 'ap@kestrel.co', seats: 64 },
            ].map((cust) => (
              <div key={cust.email} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                <div>
                  <div className="font-medium text-slate-200">{cust.name}</div>
                  <div className="font-mono text-[11px] text-slate-400">{cust.email}</div>
                </div>
                <div className="font-mono tabular-nums text-slate-400">{cust.seats} seats</div>
              </div>
            ))}
          </div>
          <button
            id="sync-customers-btn"
            type="button"
            onClick={onSyncBilling}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Refresh Accounts
          </button>
        </div>
      )}

      {currentPath === '/webhooks' && (
        <div className="space-y-4">
          <div className="text-xs text-slate-400">
            Outbound webhook endpoints receiving real-time invoice lifecycle callbacks.
          </div>
          <div className="border border-slate-800 rounded-lg p-3.5 space-y-2 bg-slate-900/40">
            <div className="font-mono text-xs text-slate-200">
              https://hooks.northstar.io/billing/events
            </div>
            <div className="text-xs text-slate-400">
              Events: invoice.created · invoice.paid · payment.failed
            </div>
          </div>
          <button
            id="test-webhook-btn"
            type="button"
            onClick={onSyncBilling}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Send Test Event
          </button>
        </div>
      )}
    </div>
  );
}
