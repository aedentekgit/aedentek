import {
  useLiveSync,
  useBranch,
  useDateFilter,
  BranchSelectField,
  D as toast,
  Ft as ReactHooks,
  L as calcRepRate,
  Mt as ripple,
  O as useScopeRef,
  Ot as isReducedMotion,
  Pt as gsap,
  R as mutateState,
  S as confirmDialog,
  St as scaleDuration,
  V as invoiceTotal,
  X as getUserById,
  Y as useGlobalState,
  _ as SelectField,
  a as AnimatedNumber,
  c as EmptyState,
  ct as formatDateRange,
  d as ProgressBar,
  ft as formatCurrency,
  g as SearchInput,
  h as StatusPill,
  ht as formatPercent,
  it as formatShortDate,
  lt as formatLongDate,
  m as PageHeader,
  mt as formatNumber,
  nt as TODAY_ISO,
  pt as formatCompactCurrency,
  q as undoAction,
  r as Card,
  s as ModalDrawer,
  t as UserAvatar,
  u as formatClientSnippet,
  ut as getDaysDiff,
  vt as Icon,
  w as openDrawer,
  y as Tabs,
  yt as jsxRuntime,
  z as getCompanyById
} from "./ui-D4_WaMI9.js";
import { usePaged } from "./pager.js";
import { l as openLegacyInvoiceModal } from "./index-DG0_cRQu.js";
import { n as BarChart, r as RadialProgress } from "./charts-rP94NVff.js";

const { useState, useEffect, useMemo, useRef, useLayoutEffect } = ReactHooks();
const runtime = jsxRuntime();
const jsxs = runtime.jsxs;
const jsx = runtime.jsx;
const Fragment = runtime.Fragment;

// Currency Formatter helper in Indian Rupees (₹)
const fmtINR = (val) => {
  const n = Number(val || 0);
  return '₹ ' + n.toLocaleString('en-IN');
};

// --- CLEAN NON-STATIC DATASETS ---
const DEFAULT_PROPAGATIONS = [];
const DEFAULT_INVOICES = [];

// Status badge helper
const renderStatusBadge = (status) => {
  const s = String(status || 'Draft').toLowerCase();
  let cls = 'fi-badge-pill';
  if (s === 'paid' || s === 'accepted') cls += ' paid';
  else if (s === 'partially paid' || s === 'sent') cls += ' partially';
  else if (s === 'overdue' || s === 'declined') cls += ' overdue';
  else cls += ' draft';

  return jsx('span', { className: cls, children: status });
};

// ==========================================================================
// 1. PRINTABLE TAX INVOICE DOCUMENT COMPONENT (id="printable-invoice-doc")
// ==========================================================================
function PrintableInvoiceDoc({ invoice }) {
  if (!invoice) return null;

  return jsxs('div', {
    id: 'printable-invoice-doc',
    className: 'printable-invoice-sheet',
    children: [
      // Top SVG Accent Header
      jsxs('div', {
        style: { position: 'relative', width: '100%', minHeight: '130px', overflow: 'hidden', background: '#ffffff' },
        children: [
          jsx('svg', {
            width: '100%',
            height: '130',
            viewBox: '0 0 794 130',
            preserveAspectRatio: 'none',
            style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '130px', zIndex: 1 },
            children: [
              jsx('polygon', { points: '0,0 435,0 345,130 0,130', fill: '#0f172a' }),
              jsx('polygon', { points: '435,0 458,0 368,130 345,130', fill: '#06b6d4' }),
              jsx('polygon', { points: '458,0 495,0 405,130 368,130', fill: '#4d33b6' })
            ]
          }),
          jsxs('div', {
            style: {
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: '100%',
              minHeight: '130px',
              padding: '0 40px'
            },
            children: [
              // Left: Company Branding
              jsxs('div', {
                style: { color: '#ffffff' },
                children: [
                  jsx('div', {
                    style: { fontSize: '20px', fontWeight: '800', letterSpacing: '-0.02em', color: '#ffffff' },
                    children: invoice.companyName || '—'
                  }),
                  jsx('div', {
                    style: { fontSize: '11px', color: '#94a3b8', marginTop: '2px' },
                    children: invoice.companyTagline || ''
                  })
                ]
              }),
              // Right: Document Badge & Meta
              jsxs('div', {
                style: { textAlign: 'right' },
                children: [
                  jsx('div', {
                    style: {
                      fontSize: '18px',
                      fontWeight: '800',
                      color: '#0f172a',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em'
                    },
                    children: invoice.gstCategory === 'Export LUT' ? 'TAX INVOICE (EXPORT LUT)' : `TAX INVOICE (${invoice.gstCategory || 'B2B'})`
                  }),
                  jsx('div', {
                    style: { fontSize: '14px', fontWeight: '700', color: '#4d33b6', marginTop: '4px' },
                    children: invoice.invoiceNumber
                  }),
                  jsxs('div', {
                    style: { fontSize: '11px', color: '#64748b', marginTop: '2px' },
                    children: ['Issue Date: ', invoice.issueDate, ' | Due: ', invoice.dueDate || 'Upon Receipt']
                  })
                ]
              })
            ]
          })
        ]
      }),

      // Two-Column Coordinates (Buyer & Supplier)
      jsxs('div', {
        style: {
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '30px',
          padding: '24px 40px',
          borderBottom: '1px solid #e2e8f0',
          background: '#f8fafc'
        },
        children: [
          // Billed To (Buyer)
          jsxs('div', {
            children: [
              jsx('div', {
                style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' },
                children: 'BILLED TO (BUYER):'
              }),
              jsx('div', { style: { fontSize: '15px', fontWeight: '700', color: '#0f172a' }, children: invoice.clientName }),
              invoice.buyerGstin && jsxs('div', { style: { fontSize: '12px', color: '#334155', marginTop: '3px' }, children: ['GSTIN: ', jsx('b', { children: invoice.buyerGstin })] }),
              invoice.buyerPan && jsxs('div', { style: { fontSize: '12px', color: '#334155' }, children: ['PAN: ', invoice.buyerPan] }),
              jsx('div', { style: { fontSize: '12px', color: '#64748b', marginTop: '4px', lineHeight: 1.4 }, children: invoice.buyerAddress || 'Registered Office Address' })
            ]
          }),
          // Issued By (Supplier)
          jsxs('div', {
            style: { textAlign: 'right' },
            children: [
              jsx('div', {
                style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' },
                children: 'ISSUED BY (SUPPLIER):'
              }),
              jsx('div', { style: { fontSize: '15px', fontWeight: '700', color: '#0f172a' }, children: invoice.companyName || '—' }),
              jsxs('div', { style: { fontSize: '12px', color: '#334155', marginTop: '3px' }, children: ['GSTIN: ', jsx('b', { children: invoice.companyGst || '—' })] }),
              jsxs('div', { style: { fontSize: '12px', color: '#334155' }, children: ['PAN: ', invoice.companyPan || '—'] }),
              jsx('div', { style: { fontSize: '12px', color: '#64748b', marginTop: '4px', lineHeight: 1.4 }, children: invoice.companyAddress || '—' })
            ]
          })
        ]
      }),

      // Deliverables / Line Items Table
      jsx('div', {
        style: { padding: '20px 40px', flex: '1 0 auto' },
        children: jsxs('table', {
          children: [
            jsx('thead', {
              children: jsxs('tr', {
                children: [
                  jsx('th', { style: { width: '40px', textAlign: 'center' }, children: 'S.No' }),
                  jsx('th', { children: 'Deliverable Description' }),
                  jsx('th', { style: { width: '80px', textAlign: 'center' }, children: 'HSN/SAC' }),
                  jsx('th', { style: { width: '100px', textAlign: 'right' }, children: 'Unit Rate' }),
                  jsx('th', { style: { width: '60px', textAlign: 'center' }, children: 'Qty' }),
                  jsx('th', { style: { width: '110px', textAlign: 'right' }, children: 'Total' })
                ]
              })
            }),
            jsx('tbody', {
              children: (invoice.items || []).map((item, idx) =>
                jsxs('tr', {
                  key: idx,
                  children: [
                    jsx('td', { style: { textAlign: 'center', color: '#64748b' }, children: item.sNo || idx + 1 }),
                    jsxs('td', {
                      children: [
                        jsx('div', { style: { fontWeight: '600' }, children: item.description }),
                        invoice.title && jsx('small', { style: { color: '#64748b', fontSize: '11px' }, children: invoice.title })
                      ]
                    }),
                    jsx('td', { style: { textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }, children: item.hsn || invoice.hsn || '—' }),
                    jsx('td', { style: { textAlign: 'right' }, children: fmtINR(item.price) }),
                    jsx('td', { style: { textAlign: 'center' }, children: item.qty || 1 }),
                    jsx('td', { style: { textAlign: 'right', fontWeight: '700' }, children: fmtINR(item.total || item.price * (item.qty || 1)) })
                  ]
                }, idx)
              )
            })
          ]
        })
      }),

      // Bottom Section: Remittance, Financial Breakdown, Signatory
      jsxs('div', {
        style: { padding: '20px 40px 30px', borderTop: '1px solid #e2e8f0', background: '#fafaf9' },
        children: [
          jsxs('div', {
            style: { display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '30px' },
            children: [
              // Left: Remittance Coordinates & Bank Details
              jsxs('div', {
                children: [
                  jsx('div', {
                    style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' },
                    children: 'REMITTANCE & BANK COORDINATES:'
                  }),
                  jsxs('div', {
                    style: { fontSize: '12px', color: '#334155', lineHeight: 1.6, background: '#ffffff', padding: '12px 16px', borderRadius: '8px', border: '1px solid #e2e8f0' },
                    children: [
                      jsxs('div', { children: [jsx('b', { children: invoice.bankDetails?.bankName || '—' }), ' | A/c: ', jsx('span', { style: { fontFamily: 'monospace', fontWeight: '600' }, children: invoice.bankDetails?.accountNumber || '—' })] }),
                      jsxs('div', { children: ['IFSC: ', jsx('span', { style: { fontFamily: 'monospace' }, children: invoice.bankDetails?.ifsc || '—' }), invoice.bankDetails?.accountType ? ` | ${invoice.bankDetails.accountType}` : ''] }),
                      jsxs('div', { children: ['UPI / VPA: ', jsx('b', { style: { color: '#4d33b6' }, children: invoice.bankDetails?.upiId || '—' })] }),
                      invoice.lutNumber && jsxs('div', { style: { color: '#059669', fontWeight: '600', marginTop: '4px' }, children: ['LUT Ref: ', invoice.lutNumber] }),
                      invoice.paymentRef && jsxs('div', { style: { color: '#2563eb', fontSize: '11px', marginTop: '4px' }, children: ['Settlement: ', invoice.paymentRef] })
                    ]
                  })
                ]
              }),

              // Right: Financial Subtotal, Tax Breakdown, Gross Total, Balance
              jsxs('div', {
                style: { display: 'flex', flexDirection: 'column', gap: '6px' },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#475569' },
                    children: [jsx('span', { children: 'Subtotal:' }), jsx('b', { children: fmtINR(invoice.subtotal) })]
                  }),
                  Number(invoice.discountAmount) > 0 && jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#14806f' },
                    children: [jsx('span', { children: invoice.discountType === 'percent' ? `Discount (${invoice.discountValue}%):` : 'Discount:' }), jsx('b', { children: '− ' + fmtINR(invoice.discountAmount) })]
                  }),
                  invoice.gstType === 'CGST+SGST' && jsxs(Fragment, {
                    children: [
                      jsxs('div', {
                        style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b' },
                        children: [jsx('span', { children: 'CGST (9%):' }), jsx('span', { children: fmtINR(invoice.cgstAmount || invoice.gstAmount / 2) })]
                      }),
                      jsxs('div', {
                        style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b' },
                        children: [jsx('span', { children: 'SGST (9%):' }), jsx('span', { children: fmtINR(invoice.sgstAmount || invoice.gstAmount / 2) })]
                      })
                    ]
                  }),
                  invoice.gstType === 'IGST' && jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b' },
                    children: [jsx('span', { children: 'IGST (18%):' }), jsx('span', { children: fmtINR(invoice.gstAmount) })]
                  }),
                  (invoice.gstCategory === 'Export LUT' || invoice.gstType === 'Export LUT') && jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#059669', fontStyle: 'italic' },
                    children: [jsx('span', { children: 'Export LUT (0%):' }), jsx('span', { children: '₹ 0 (Zero-Rated)' })]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '800', color: '#0f172a', borderTop: '2px solid #cbd5e1', paddingTop: '8px', marginTop: '4px' },
                    children: [jsx('span', { children: 'Gross Total:' }), jsx('span', { style: { color: '#4d33b6' }, children: fmtINR(invoice.totalAmount) })]
                  }),
                  Number(invoice.advanceAmount) > 0 && jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', color: '#0f766e', fontWeight: '600' },
                    children: [jsx('span', { children: `Advance Paid${invoice.advanceDate ? ` (${invoice.advanceDate})` : ''}:` }), jsx('span', { children: '− ' + fmtINR(invoice.advanceAmount) })]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#10b981', fontWeight: '600' },
                    children: [jsx('span', { children: 'Total Amount Paid:' }), jsx('span', { children: fmtINR(invoice.paidAmount) })]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: '700', color: invoice.balance > 0 ? '#ef4444' : '#10b981', background: '#f1f5f9', padding: '6px 10px', borderRadius: '6px' },
                    children: [jsx('span', { children: 'Balance Due:' }), jsx('span', { children: fmtINR(invoice.balance) })]
                  })
                ]
              })
            ]
          }),

          // Signatory Footer
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' },
            children: [
              jsx('div', {
                style: { fontSize: '11px', color: '#94a3b8', fontStyle: 'italic', maxWidth: '400px' },
                children: invoice.notes || 'This is a computer-generated tax invoice issued in accordance with statutory GST compliance.'
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'center', gap: '16px', textAlign: 'right' },
                children: [
                  jsxs('div', {
                    className: 'printable-seal-badge',
                    children: [
                      jsx('span', { children: (invoice.companyName || 'ISSUER').split(/\s+/)[0].toUpperCase() }),
                      jsx('span', { style: { fontSize: '7px' }, children: 'DIGITAL SEAL' }),
                      jsx('span', { children: 'VERIFIED' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '11px', color: '#64748b' }, children: invoice.companyName ? `For ${invoice.companyName}` : '' }),
                      jsx('div', { style: { fontSize: '14px', fontWeight: '700', color: '#0f172a', marginTop: '30px' }, children: invoice.signatoryName || '—' }),
                      jsx('div', { style: { fontSize: '11px', color: '#64748b' }, children: invoice.signatoryDesignation || 'Authorised Signatory' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

// ==========================================================================
// 2. PRINTABLE COMMERCIAL PROPAGATION DOCUMENT COMPONENT (id="printable-propagation-doc")
// ==========================================================================
function PrintablePropagationDoc({ propagation, onConvert }) {
  if (!propagation) return null;

  return jsxs('div', {
    id: 'printable-propagation-doc',
    className: 'printable-invoice-sheet',
    children: [
      // Top SVG Accent Header
      jsxs('div', {
        style: { position: 'relative', width: '100%', minHeight: '130px', overflow: 'hidden', background: '#ffffff' },
        children: [
          jsx('svg', {
            width: '100%',
            height: '130',
            viewBox: '0 0 794 130',
            preserveAspectRatio: 'none',
            style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '130px', zIndex: 1 },
            children: [
              jsx('polygon', { points: '0,0 435,0 345,130 0,130', fill: '#0f172a' }),
              jsx('polygon', { points: '435,0 458,0 368,130 345,130', fill: '#06b6d4' }),
              jsx('polygon', { points: '458,0 495,0 405,130 368,130', fill: '#4d33b6' })
            ]
          }),
          jsxs('div', {
            style: {
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: '100%',
              minHeight: '130px',
              padding: '0 40px'
            },
            children: [
              // Left: Company Branding
              jsxs('div', {
                style: { color: '#ffffff' },
                children: [
                  jsx('div', {
                    style: { fontSize: '20px', fontWeight: '800', letterSpacing: '-0.02em', color: '#ffffff' },
                    children: propagation.companyName || '—'
                  }),
                  jsx('div', {
                    style: { fontSize: '11px', color: '#94a3b8', marginTop: '2px' },
                    children: 'Commercial Scope Proposals & Deliverables'
                  })
                ]
              }),
              // Right: Document Badge & Meta
              jsxs('div', {
                style: { textAlign: 'right' },
                children: [
                  jsx('div', {
                    style: {
                      fontSize: '18px',
                      fontWeight: '800',
                      color: '#0f172a',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em'
                    },
                    children: 'COMMERCIAL PROPAGATION'
                  }),
                  jsx('div', {
                    style: { fontSize: '14px', fontWeight: '700', color: '#4d33b6', marginTop: '4px' },
                    children: propagation.propagationNumber
                  }),
                  jsxs('div', {
                    style: { fontSize: '11px', color: '#64748b', marginTop: '2px' },
                    children: ['Issue Date: ', propagation.issueDate, ' | Valid Until: ', propagation.validUntil || 'Net 30']
                  })
                ]
              })
            ]
          })
        ]
      }),

      // Two-Column Metadata (Client & Corporate)
      jsxs('div', {
        style: {
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '30px',
          padding: '24px 40px',
          borderBottom: '1px solid #e2e8f0',
          background: '#f8fafc'
        },
        children: [
          // Presented To Client
          jsxs('div', {
            children: [
              jsx('div', {
                style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' },
                children: 'PROPOSED SCOPE FOR:'
              }),
              jsx('div', { style: { fontSize: '15px', fontWeight: '700', color: '#0f172a' }, children: propagation.clientName }),
              jsx('div', { style: { fontSize: '13px', fontWeight: '600', color: '#4d33b6', marginTop: '4px' }, children: propagation.title }),
              jsx('div', { style: { fontSize: '12px', color: '#64748b', marginTop: '4px', lineHeight: 1.4 }, children: propagation.notes || 'Formal statement of work and contractual delivery commitment.' })
            ]
          }),
          // Issued By (Supplier)
          jsxs('div', {
            style: { textAlign: 'right' },
            children: [
              jsx('div', {
                style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' },
                children: 'COMMERCIAL ORIGINATOR:'
              }),
              jsx('div', { style: { fontSize: '15px', fontWeight: '700', color: '#0f172a' }, children: propagation.companyName || '—' }),
              jsxs('div', { style: { fontSize: '12px', color: '#334155', marginTop: '3px' }, children: ['GSTIN: ', jsx('b', { children: propagation.companyGst || '—' })] }),
              jsx('div', { style: { fontSize: '12px', color: '#64748b', marginTop: '4px' }, children: propagation.companyAddress || '—' })
            ]
          })
        ]
      }),

      // Deliverables / Line Items Table
      jsx('div', {
        style: { padding: '20px 40px', flex: '1 0 auto' },
        children: jsxs('table', {
          children: [
            jsx('thead', {
              children: jsxs('tr', {
                children: [
                  jsx('th', { style: { width: '40px', textAlign: 'center' }, children: 'S.No' }),
                  jsx('th', { children: 'Deliverable Scope Description' }),
                  jsx('th', { style: { width: '80px', textAlign: 'center' }, children: 'Qty / Units' }),
                  jsx('th', { style: { width: '120px', textAlign: 'right' }, children: 'Unit Rate' }),
                  jsx('th', { style: { width: '130px', textAlign: 'right' }, children: 'Total (₹)' })
                ]
              })
            }),
            jsx('tbody', {
              children: (propagation.items || []).map((item, idx) =>
                jsxs('tr', {
                  key: idx,
                  children: [
                    jsx('td', { style: { textAlign: 'center', color: '#64748b' }, children: idx + 1 }),
                    jsx('td', { style: { fontWeight: '600' }, children: item.description }),
                    jsx('td', { style: { textAlign: 'center' }, children: item.qty || item.quantity || 1 }),
                    jsx('td', { style: { textAlign: 'right' }, children: fmtINR(item.rate) }),
                    jsx('td', { style: { textAlign: 'right', fontWeight: '700' }, children: fmtINR(item.amount || (item.qty || 1) * item.rate) })
                  ]
                }, idx)
              )
            })
          ]
        })
      }),

      // Bottom Section: Scope Total, Terms & Convert Action
      jsxs('div', {
        style: { padding: '20px 40px 30px', borderTop: '1px solid #e2e8f0', background: '#fafaf9' },
        children: [
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
            children: [
              jsxs('div', {
                children: [
                  jsx('div', { style: { fontSize: '11px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em' }, children: 'COMMERCIAL TERMS:' }),
                  jsx('div', { style: { fontSize: '12px', color: '#64748b', marginTop: '4px' }, children: 'Rates exclude statutory GST. Upon acceptance, invoice is generated with applicable GST regime.' })
                ]
              }),
              jsxs('div', {
                style: { textAlign: 'right' },
                children: [
                  jsx('div', { style: { fontSize: '12px', color: '#64748b' }, children: 'Total Scope Amount' }),
                  jsx('div', { style: { fontSize: '24px', fontWeight: '800', color: '#4d33b6' }, children: fmtINR(propagation.subtotal || propagation.total) })
                ]
              })
            ]
          }),

          // Signatory & 1-Click Convert Footer
          jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' },
            children: [
              onConvert && jsxs('button', {
                type: 'button',
                className: 'btn btn--primary',
                style: { display: 'inline-flex', alignItems: 'center', gap: '8px' },
                onClick: onConvert,
                children: [
                  jsx(Icon, { name: 'finance' }),
                  'Convert to Tax Invoice (1-Click)'
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', alignItems: 'center', gap: '16px', textAlign: 'right', marginLeft: 'auto' },
                children: [
                  jsxs('div', {
                    className: 'printable-seal-badge',
                    children: [
                      jsx('span', { children: (propagation.companyName || 'ISSUER').split(/\s+/)[0].toUpperCase() }),
                      jsx('span', { style: { fontSize: '7px' }, children: 'PROPOSAL SEAL' }),
                      jsx('span', { children: 'APPROVED' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('div', { style: { fontSize: '11px', color: '#64748b' }, children: propagation.companyName ? `For ${propagation.companyName}` : '' }),
                      jsx('div', { style: { fontSize: '14px', fontWeight: '700', color: '#0f172a', marginTop: '24px' }, children: propagation.signatoryName || '—' }),
                      jsx('div', { style: { fontSize: '11px', color: '#64748b' }, children: propagation.signatoryDesignation || 'Authorised Signatory' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}

// ==========================================================================
// 3. TAX INVOICES DIRECTORY COMPONENT
// ==========================================================================
function TaxInvoicesView({ openId, onNewInvoice }) {
  const { activeBranch } = useBranch();
  const df = useDateFilter();
  const branchFilter = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const [invoices, setInvoices] = useState(DEFAULT_INVOICES);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [loading, setLoading] = useState(false);
  const scopeRef = useScopeRef();
  const paged = usePaged('/api/invoices', { q: search.trim(), status: filterStatus === 'all' ? '' : filterStatus, branch: branchFilter, startDate: df.isFiltered ? df.startDate : '', endDate: df.isFiltered ? df.endDate : '' }, { noun: 'invoices' });
  const pageRows = paged.rows;
  const pageOffset = paged.pagination ? paged.pagination.from - 1 : 0;

  // Load Invoices from API
  const loadInvoices = async (opts = {}) => {
    if (!opts.skipPaged) paged.reload();
    try {
      if (!opts.silent) setLoading(true);
      const qp = [];
      if (branchFilter) qp.push(`branch=${encodeURIComponent(branchFilter)}`);
      if (df.isFiltered && df.startDate) qp.push(`startDate=${encodeURIComponent(df.startDate)}`);
      if (df.isFiltered && df.endDate) qp.push(`endDate=${encodeURIComponent(df.endDate)}`);
      const res = await fetch(`/api/invoices${qp.length ? `?${qp.join('&')}` : ''}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          setInvoices(json.data);
          return;
        }
      }
    } catch {
      // Fallback to default invoices
    } finally {
      if (!opts.silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, [branchFilter, df.isFiltered, df.startDate, df.endDate]);

  useLiveSync(() => {
    loadInvoices({ silent: true, skipPaged: true });
  }, ['invoices', 'propagations', 'clients', 'accounts', 'branches', 'settings']);

  // Open drawer if openId passed
  useEffect(() => {
    if (openId) {
      const match = invoices.find(i => i._id === openId || i.invoiceNumber === openId);
      if (match) {
        openInvoiceDetail(match);
      }
    }
  }, [openId, invoices]);

  // Edit an existing invoice (reuses the create form, prefilled)
  const openEditInvoice = (invoice) => {
    window.dispatchEvent(new CustomEvent('financeEditInvoice', { detail: invoice }));
  };

  // Delete an invoice (themed confirmation first)
  const deleteInvoiceRow = async (invoice) => {
    const paid = Number(invoice.paidAmount || 0);
    const warn = paid > 0 ? ` It already has ${fmtINR(paid)} of recorded payments, which will be removed with it.` : '';
    if (!(await window.themedConfirm(`Delete invoice ${invoice.invoiceNumber}?${warn} This cannot be undone.`))) return;
    try {
      const res = await fetch(`/api/invoices/${invoice._id}`, { method: 'DELETE' });
      if (res.ok) {
        toast(`Invoice ${invoice.invoiceNumber} deleted`, { icon: 'trash' });
        loadInvoices();
      } else {
        const j = await res.json().catch(() => ({}));
        toast(j.message || 'Could not delete the invoice', { icon: 'alert' });
      }
    } catch (err) {
      toast('Error deleting invoice: ' + err.message, { icon: 'alert' });
    }
  };

  // Open Invoice Detail Drawer
  const openInvoiceDetail = (invoice) => {
    openDrawer(
      jsxs(ModalDrawer, {
        title: invoice.invoiceNumber,
        sub: `${invoice.clientName} — ${invoice.title}`,
        tools: renderStatusBadge(invoice.status),
        foot: jsxs(Fragment, {
          children: [
            jsxs('button', {
              className: 'btn btn--ghost',
              type: 'button',
              onClick: () => window.print(),
              children: [jsx(Icon, { name: 'download' }), 'Print / Save PDF']
            }),
            invoice.balance > 0 && jsxs('button', {
              className: 'btn btn--primary',
              type: 'button',
              onClick: () => openPaymentModal(invoice),
              children: [jsx(Icon, { name: 'check' }), 'Record Payment']
            })
          ]
        }),
        children: [
          jsx('div', {
            style: { overflowX: 'auto', padding: '10px 0' },
            children: jsx(InvoiceDocView, { invoice })
          })
        ]
      })
    );
  };

  // Open Payment Recording Modal
  const openPaymentModal = (invoice) => {
    let enteredAmount = '';
    let paymentRef = '';
    let paymentMode = '';

    const submitPayment = async () => {
      try {
        const res = await fetch(`/api/invoices/${invoice._id}/payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: enteredAmount, paymentRef, paymentMode })
        });
        if (res.ok) {
          toast(`Payment of ${fmtINR(enteredAmount)} recorded successfully`, { icon: 'check' });
          loadInvoices();
        } else {
          // Local update fallback
          setInvoices(prev => prev.map(inv => {
            if (inv._id === invoice._id) {
              const newPaid = inv.paidAmount + enteredAmount;
              const newBal = Math.max(0, inv.totalAmount - newPaid);
              return { ...inv, paidAmount: newPaid, balance: newBal, status: newBal === 0 ? 'Paid' : 'Partially Paid' };
            }
            return inv;
          }));
          toast(`Payment of ${fmtINR(enteredAmount)} recorded locally`, { icon: 'check' });
        }
      } catch {
        toast('Failed to record payment', { icon: 'clock' });
      }
    };

    openDrawer(
      jsxs(ModalDrawer, {
        title: `Record Payment for ${invoice.invoiceNumber}`,
        sub: `Remaining Balance: ${fmtINR(invoice.balance)}`,
        foot: jsxs(Fragment, {
          children: [
            jsx('button', { className: 'btn', type: 'button', onClick: () => window.dispatchEvent(new CustomEvent('closeDrawer')), children: 'Cancel' }),
            jsx('button', { className: 'btn btn--primary', type: 'button', onClick: submitPayment, children: 'Confirm Settlement' })
          ]
        }),
        children: [
          jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: '14px' },
            children: [
              jsxs('label', {
                className: 'field',
                children: [
                  jsx('span', { children: 'Payment Amount (₹) *' }),
                  jsx('input', {
                    className: 'input',
                    type: 'number',
                    defaultValue: '',
                    placeholder: String(invoice.balance || 0),
                    onChange: e => { enteredAmount = Number(e.target.value); }
                  })
                ]
              }),
              jsxs('label', {
                className: 'field',
                children: [
                  jsx('span', { children: 'Payment Reference (UTR / Bank Ref) *' }),
                  jsx('input', {
                    className: 'input',
                    defaultValue: '',
                    placeholder: 'Enter UTR / bank reference',
                    onChange: e => { paymentRef = e.target.value; }
                  })
                ]
              }),
              jsxs('label', {
                className: 'field',
                children: [
                  jsx('span', { children: 'Payment Mode *' }),
                  jsxs('select', {
                    className: 'select',
                    defaultValue: '',
                    onChange: e => { paymentMode = e.target.value; },
                    children: [
                      jsx('option', { value: '', children: 'Select payment mode…' }),
                      jsx('option', { value: 'Bank Transfer (NEFT/RTGS)', children: 'Bank Transfer (NEFT/RTGS)' }),
                      jsx('option', { value: 'UPI / Instant VPA', children: 'UPI / Instant VPA' }),
                      jsx('option', { value: 'International SWIFT Wire', children: 'International SWIFT Wire' }),
                      jsx('option', { value: 'Corporate Cheque', children: 'Corporate Cheque' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    );
  };

  // KPIs Calculations
  const totalInvoiced = invoices.reduce((acc, i) => acc + (i.totalAmount || 0), 0);
  const totalPaid = invoices.reduce((acc, i) => acc + (i.paidAmount || 0), 0);
  const totalOutstanding = invoices.reduce((acc, i) => acc + (i.balance || 0), 0);
  const totalGst = invoices.reduce((acc, i) => acc + (i.tax || i.gstAmount || 0), 0);

  // Filtered invoices
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter(inv => {
      const matchFilter = filterStatus === 'all' || inv.status.toLowerCase() === filterStatus.toLowerCase();
      const matchSearch = !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.clientName && inv.clientName.toLowerCase().includes(q)) ||
        (inv.title && inv.title.toLowerCase().includes(q));
      return matchFilter && matchSearch;
    });
  }, [invoices, search, filterStatus]);

  const countByStatus = (status) => {
    if (status === 'all') return invoices.length;
    return invoices.filter(i => i.status.toLowerCase() === status.toLowerCase()).length;
  };

    // Export Invoices CSV
  const handleExportCSV = () => {
    const headers = ['Invoice #', 'Client Name', 'Scope / Title', 'Subtotal', 'GST Regime', 'Tax', 'Total Due', 'Paid', 'Balance', 'Status', 'Mode'];
    const rows = filtered.map(inv => [
      `"${inv.invoiceNumber || ''}"`,
      `"${(inv.clientName || '').replace(/"/g, '""')}"`,
      `"${(inv.title || '').replace(/"/g, '""')}"`,
      inv.subtotal || 0,
      `"${inv.gstType || 'CGST+SGST'}"`,
      inv.tax || 0,
      inv.totalAmount || 0,
      inv.paidAmount || 0,
      inv.balance || 0,
      `"${inv.status || ''}"`,
      `"${inv.gstCategory || 'B2B'}"`
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Aedentek_Invoices_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return jsxs('div', {
    ref: scopeRef,
    children: [
      // Top Live KPIs
      jsxs('div', {
        className: 'kpis fi-kpis',
        children: [
          // Total Revenue Invoiced
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'cobalt',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'finance' }) }),
                  'Total Invoiced'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(totalInvoiced || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: [`${invoices.length} statutory tax invoices`] })
            ]
          }),

          // Paid Inward Collections
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'teal',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'check' }) }),
                  'Inward Collections'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', style: { color: '#10b981' }, value: Number(totalPaid || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: ['Reconciled bank settlements'] })
            ]
          }),

          // Outstanding Balance Due
          jsxs('div', {
            className: 'kpi',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon fi-bad', children: jsx(Icon, { name: 'clock' }) }),
                  'Outstanding Balance'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', style: { color: totalOutstanding > 0 ? '#ef4444' : 'inherit' }, value: Number(totalOutstanding || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: [`${countByStatus('Sent') + countByStatus('Partially Paid')} invoices awaiting settlement`] })
            ]
          }),

          // Statutory GST Assessed
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'amber',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'sparkle' }) }),
                  'GST Tax Assessed'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(totalGst || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: ['CGST, SGST & IGST Slabs'] })
            ]
          })
        ]
      }),

      // Main Toolbar & Invoices Summary Table in Unified Master Card
      jsx(Card, {
        flush: true,
        children: jsxs('div', {
          children: [
            jsxs('div', {
              className: 'toolbar fi-toolbar',
              style: { padding: '16px 20px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line)', marginBottom: 0 },
              children: [
                jsx(SearchInput, {
                  value: search,
                  onChange: setSearch,
                  placeholder: 'Search invoice #, client...'
                }),
                jsx('span', { style: { flex: 1 } }),
                jsx('select', {
                  className: 'select table-filter-select',
                  value: filterStatus,
                  onChange: (e) => setFilterStatus(e.target.value),
                  children: [
                    jsx('option', { value: 'all', children: 'All Invoices' }),
                    jsx('option', { value: 'Paid', children: 'Paid' }),
                    jsx('option', { value: 'Partially Paid', children: 'Partially Paid' }),
                    jsx('option', { value: 'Sent', children: 'Sent' }),
                    jsx('option', { value: 'Draft', children: 'Draft' })
                  ]
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--ghost',
                  style: { height: 38 },
                  onClick: handleExportCSV,
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'download' }), 'Export CSV']
                  })
                }),
                onNewInvoice && jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  style: { height: 38 },
                  onClick: onNewInvoice,
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'plus' }), 'Create Tax Invoice']
                  })
                })
              ]
            }),
            jsxs('div', {
              className: 'table-wrap',
              children: jsxs('table', {
                className: 'table table--stack fi-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { style: { width: 56, textAlign: 'center' }, children: 'S No' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Invoice #' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Client Name' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Branch' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Subtotal' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'GST Regime' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Tax' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Total Due' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Paid' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Balance' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Status' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Mode' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Action' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: pageRows.length ? pageRows.map((inv, idx) =>
                      jsxs('tr', {
                        key: inv._id || inv.invoiceNumber,
                        className: 'is-click',
                        'data-row': '',
                        onClick: () => openInvoiceDetail(inv),
                        children: [
                          jsx('td', {
                            style: { textAlign: 'center', verticalAlign: 'middle' },
                            children: jsx('span', {
                              className: 'sno-pill sno-pill--normal',
                              children: idx + pageOffset + 1
                            })
                          }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsx('b', { style: { fontFamily: 'monospace' }, children: inv.invoiceNumber }) }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsx('b', { children: inv.clientName }) }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsx('span', { className: 'branch-pill', children: inv.branch || '—' }) }),
                          jsx('td', { style: { textAlign: 'center', color: 'var(--muted)' }, children: fmtINR(inv.subtotal || inv.baseAmount) }),
                          jsx('td', {
                            style: { textAlign: 'center' },
                            children: jsx('span', {
                              className: 'fi-regime-tag',
                              children: [
                                inv.gstType || 'CGST+SGST',
                                ` (${inv.gstRate ?? 18}%)`
                              ]
                            })
                          }),
                          jsx('td', { style: { textAlign: 'center' }, children: fmtINR(inv.tax || inv.gstAmount) }),
                          jsx('td', { style: { textAlign: 'center', fontWeight: '700', color: 'var(--text)' }, children: fmtINR(inv.totalAmount) }),
                          jsx('td', { style: { textAlign: 'center', color: '#10b981', fontWeight: '600' }, children: fmtINR(inv.paidAmount) }),
                          jsx('td', { style: { textAlign: 'center', color: inv.balance > 0 ? '#ef4444' : '#10b981', fontWeight: '700' }, children: fmtINR(inv.balance) }),
                          jsx('td', { style: { textAlign: 'center' }, children: renderStatusBadge(inv.status) }),
                          jsx('td', {
                            style: { textAlign: 'center' },
                            children: jsx('span', {
                              className: 'admin-tax-badge',
                              style: { background: inv.gstCategory === 'B2B' ? 'rgba(59,130,246,0.15)' : inv.gstCategory === 'Export LUT' ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.15)', color: inv.gstCategory === 'B2B' ? '#3b82f6' : inv.gstCategory === 'Export LUT' ? '#10b981' : '#94a3b8' },
                              children: inv.gstCategory || 'B2B'
                            })
                          }),
                          jsx('td', {
                            style: { textAlign: 'center' },
                            children: jsxs('div', { style: { display: 'inline-flex', gap: 6 }, children: [
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--view',
                                title: 'Preview Tax Invoice',
                                'aria-label': 'Preview Tax Invoice',
                                onClick: (e) => { e.stopPropagation(); openInvoiceDetail(inv); },
                                children: jsx(Icon, { name: 'eye' })
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--edit',
                                title: 'Edit Tax Invoice',
                                'aria-label': 'Edit Tax Invoice',
                                onClick: (e) => { e.stopPropagation(); openEditInvoice(inv); },
                                children: jsx(Icon, { name: 'edit' })
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--delete',
                                title: 'Delete Tax Invoice',
                                'aria-label': 'Delete Tax Invoice',
                                onClick: (e) => { e.stopPropagation(); deleteInvoiceRow(inv); },
                                children: jsx(Icon, { name: 'trash' })
                              })
                            ] })
                          })
                        ]
                      }, inv._id || inv.invoiceNumber)
                    ) : [jsx('tr', { key: 'empty', className: 'cd-empty-row', children: jsx('td', { colSpan: 13, className: 'cd-empty-td', children: jsx(EmptyState, { icon: 'finance', title: search ? `No invoices match "${search}"` : 'No invoices in this status', text: 'Try selecting a different filter option or clear your search query.' }) }) })]
                  })
                ]
              })
            }),
            paged.pager
          ]
        })
      })
    ]
  });
}

// ==========================================================================
// 4. COMMERCIAL PROPAGATIONS DIRECTORY COMPONENT
// ==========================================================================
function CommercialPropagationsView({ openId, onNewPropagation }) {
  const { activeBranch } = useBranch();
  const branchFilter = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const [propagations, setPropagations] = useState(DEFAULT_PROPAGATIONS);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [loading, setLoading] = useState(false);
  const scopeRef = useScopeRef();
  const paged = usePaged('/api/propagations', { q: search.trim(), status: filterStatus === 'all' ? '' : filterStatus, branch: branchFilter }, { noun: 'proposals' });
  const pageRows = paged.rows;
  const pageOffset = paged.pagination ? paged.pagination.from - 1 : 0;

  // Load Propagations from API
  const loadPropagations = async (opts = {}) => {
    if (!opts.skipPaged) paged.reload();
    try {
      if (!opts.silent) setLoading(true);
      const res = await fetch(`/api/propagations${branchFilter ? `?branch=${encodeURIComponent(branchFilter)}` : ''}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          setPropagations(json.data);
          return;
        }
      }
    } catch {
      // Fallback
    } finally {
      if (!opts.silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadPropagations();
  }, [branchFilter]);

  useLiveSync(() => {
    loadPropagations({ silent: true, skipPaged: true });
  }, ['propagations', 'invoices', 'clients', 'branches', 'settings']);

  // Open drawer if openId passed
  useEffect(() => {
    if (openId) {
      const match = propagations.find(p => p._id === openId || p.propagationNumber === openId);
      if (match) {
        openPropagationDetail(match);
      }
    }
  }, [openId, propagations]);

  // Edit / delete a proposal
  const openEditPropagation = (prop) => {
    openDrawer(
      jsx(CreatePropagationModal, {
        propagation: prop,
        onClose: () => openDrawer(null),
        onSuccess: () => { openDrawer(null); loadPropagations(); }
      })
    );
  };
  const deletePropagationRow = async (prop) => {
    if (!await confirmDialog({
      title: `Delete ${prop.propagationNumber}?`,
      text: `The proposal for ${prop.clientName} will be removed permanently. This cannot be undone.`,
      ok: 'Delete',
      danger: true
    })) return;
    try {
      const res = await fetch(`/api/propagations/${prop._id}`, { method: 'DELETE' });
      if (res.ok) {
        toast(`${prop.propagationNumber} deleted`, { icon: 'trash' });
        loadPropagations();
      } else {
        const err = await res.json().catch(() => ({}));
        toast(err.message || 'Could not delete the proposal', { icon: 'alert' });
      }
    } catch (e) {
      toast('Could not delete the proposal: ' + e.message, { icon: 'alert' });
    }
  };

  // 1-Click Conversion Engine Trigger
  const handleConvert = async (propagation) => {
    if (!await confirmDialog({
      title: `Convert ${propagation.propagationNumber} to Tax Invoice?`,
      text: `This will auto-assign the next sequential invoice number, apply statutory GST (18%), and mark this proposal as Accepted.`,
      ok: 'Convert to Invoice'
    })) return;

    try {
      const res = await fetch(`/api/propagations/${propagation._id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      if (res.ok) {
        const json = await res.json();
        toast(`Generated Invoice ${json.invoice?.invoiceNumber || ''} successfully!`, { icon: 'check' });
        loadPropagations();
        // Redirect to Invoices tab or open newly created invoice
        setTimeout(() => {
          if (window.__navigate) window.__navigate('/finance/invoices');
          else {
            history.pushState(null, '', '/finance/invoices');
            window.dispatchEvent(new Event('popstate'));
          }
        }, 1200);
      } else {
        // Fallback simulation
        setPropagations(prev => prev.map(p => p._id === propagation._id ? { ...p, status: 'Accepted' } : p));
        toast(`Propagation ${propagation.propagationNumber} converted to Invoice`, { icon: 'check' });
      }
    } catch {
      toast('Failed to convert propagation', { icon: 'clock' });
    }
  };

  // Open Propagation Detail Drawer
  const openPropagationDetail = (propagation) => {
    openDrawer(
      jsxs(ModalDrawer, {
        title: propagation.propagationNumber,
        sub: `${propagation.clientName} — ${propagation.title}`,
        tools: renderStatusBadge(propagation.status),
        foot: jsxs(Fragment, {
          children: [
            jsxs('button', {
              className: 'btn btn--ghost',
              type: 'button',
              onClick: () => window.print(),
              children: [jsx(Icon, { name: 'download' }), 'Print / Save PDF']
            }),
            propagation.status !== 'Accepted' && jsxs('button', {
              className: 'btn btn--primary',
              type: 'button',
              onClick: () => handleConvert(propagation),
              children: [jsx(Icon, { name: 'finance' }), 'Convert to Invoice (1-Click)']
            })
          ]
        }),
        children: [
          jsx('div', {
            style: { overflowX: 'auto', padding: '10px 0' },
            children: jsx(PrintablePropagationDoc, {
              propagation,
              onConvert: propagation.status !== 'Accepted' ? () => handleConvert(propagation) : null
            })
          })
        ]
      })
    );
  };

  // KPIs
  const totalScope = propagations.reduce((acc, p) => acc + (p.subtotal || p.total || 0), 0);
  const acceptedScope = propagations.filter(p => p.status === 'Accepted').reduce((acc, p) => acc + (p.subtotal || p.total || 0), 0);
  const sentScope = propagations.filter(p => p.status === 'Sent').reduce((acc, p) => acc + (p.subtotal || p.total || 0), 0);

  // Filtered
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return propagations.filter(prop => {
      const matchFilter = filterStatus === 'all' || prop.status.toLowerCase() === filterStatus.toLowerCase();
      const matchSearch = !q ||
        prop.propagationNumber.toLowerCase().includes(q) ||
        (prop.clientName && prop.clientName.toLowerCase().includes(q)) ||
        (prop.title && prop.title.toLowerCase().includes(q));
      return matchFilter && matchSearch;
    });
  }, [propagations, search, filterStatus]);

  const countByStatus = (status) => {
    if (status === 'all') return propagations.length;
    return propagations.filter(p => p.status.toLowerCase() === status.toLowerCase()).length;
  };

    // Export Propagations CSV
  const handleExportPropagationsCSV = () => {
    const headers = ['Propagation #', 'Client Name', 'Scope / Project Title', 'Scope Amount', 'Status', 'Issue Date', 'Validity Date', 'Deliverables'];
    const rows = filtered.map(prop => [
      `"${prop.propagationNumber || ''}"`,
      `"${(prop.clientName || '').replace(/"/g, '""')}"`,
      `"${(prop.title || '').replace(/"/g, '""')}"`,
      prop.totalAmount || 0,
      `"${prop.status || ''}"`,
      `"${prop.date || ''}"`,
      `"${prop.validUntil || ''}"`,
      (prop.lineItems || []).length
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Aedentek_Commercial_Propagations_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return jsxs('div', {
    ref: scopeRef,
    children: [
      // Top Live KPIs
      jsxs('div', {
        className: 'kpis fi-kpis',
        children: [
          // Total Scope Proposals Value
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'cobalt',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'finance' }) }),
                  'Total Scope Value'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(totalScope || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: [`${propagations.length} commercial quotations`] })
            ]
          }),

          // Accepted Scope (Ready for Conversion)
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'teal',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'check' }) }),
                  'Accepted Commitments'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', style: { color: '#10b981' }, value: Number(acceptedScope || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: ['Ready for 1-click invoice conversion'] })
            ]
          }),

          // Under Client Review
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'amber',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'clock' }) }),
                  'Under Client Review'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(sentScope || 0), fmt: fmtINR }),
              jsxs('span', { className: 'kpi__foot', children: [`${countByStatus('Sent')} proposals active`] })
            ]
          }),

          // Quotation Win Rate
          jsxs('div', {
            className: 'kpi',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'sparkle' }) }),
                  'Win / Acceptance Rate'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Math.round((countByStatus('Accepted') / (propagations.length || 1)) * 100), fmt: (v) => `${Math.round(v)}%` }),
              jsxs('span', { className: 'kpi__foot', children: ['Commercial acceptance pipeline'] })
            ]
          })
        ]
      }),

      // Main Toolbar & Filter Chips
      // Main Toolbar & Propagations Summary Table in Unified Master Card
      jsx(Card, {
        flush: true,
        children: jsxs('div', {
          children: [
            jsxs('div', {
              className: 'toolbar fi-toolbar',
              style: { padding: '16px 20px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line)', marginBottom: 0 },
              children: [
                jsx(SearchInput, {
                  value: search,
                  onChange: setSearch,
                  placeholder: 'Search proposal #, client, or deliverables...'
                }),
                jsx('span', { style: { flex: 1 } }),
                jsx('select', {
                  className: 'select table-filter-select',
                  value: filterStatus,
                  onChange: (e) => setFilterStatus(e.target.value),
                  children: [
                    jsx('option', { value: 'all', children: 'All Proposals' }),
                    jsx('option', { value: 'Accepted', children: 'Accepted' }),
                    jsx('option', { value: 'Sent', children: 'Sent' }),
                    jsx('option', { value: 'Draft', children: 'Draft' })
                  ]
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--ghost',
                  style: { height: 38 },
                  onClick: handleExportPropagationsCSV,
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'download' }), 'Export CSV']
                  })
                }),
                onNewPropagation && jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  style: { height: 38 },
                  onClick: onNewPropagation,
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'plus' }), 'Create Proposal']
                  })
                })
              ]
            }),
jsxs('div', {
              className: 'table-wrap',
              children: jsxs('table', {
                className: 'table table--stack fi-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { style: { width: 56, textAlign: 'center' }, children: 'S No' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Propagation #' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Client Name' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Branch' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Scope / Project Title' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Scope Amount' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Status' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Issue Date' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Validity Date' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Deliverables' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Action' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: pageRows.length ? pageRows.map((prop, idx) =>
                      jsxs('tr', {
                        key: prop._id || prop.propagationNumber,
                        className: 'is-click',
                        'data-row': '',
                        onClick: () => openPropagationDetail(prop),
                        children: [
                          jsx('td', {
                            style: { textAlign: 'center', verticalAlign: 'middle' },
                            children: jsx('span', {
                              className: 'sno-pill sno-pill--normal',
                              children: idx + pageOffset + 1
                            })
                          }),
                          jsx('td', {
                            style: { textAlign: 'center' },
                            children: jsxs('div', {
                              children: [
                                jsx('b', { style: { fontFamily: 'monospace' }, children: prop.propagationNumber }),
                                prop.convertedInvoiceNumber && jsx('div', { style: { fontSize: '11px', color: '#10b981' }, children: `Converted: ${prop.convertedInvoiceNumber}` })
                              ]
                            })
                          }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsx('b', { children: prop.clientName }) }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsx('span', { className: 'branch-pill', children: prop.branch || '—' }) }),
                          jsx('td', { style: { maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }, children: prop.title }),
                          jsx('td', { style: { textAlign: 'center', fontWeight: '700', color: 'var(--text)' }, children: fmtINR(prop.total ?? prop.totalAmount) }),
                          jsx('td', { style: { textAlign: 'center' }, children: renderStatusBadge(prop.status) }),
                          jsx('td', { style: { textAlign: 'center' }, children: prop.issueDate || String(prop.date || '').slice(0, 10) }),
                          jsx('td', { style: { textAlign: 'center' }, children: prop.validUntil }),
                          jsx('td', { style: { textAlign: 'center' }, children: jsxs('span', { className: 'admin-tax-badge', style: { background: 'var(--card-2)', color: 'var(--text)' }, children: [`${(prop.lineItems || []).length} items`] }) }),
                          jsx('td', {
                            style: { textAlign: 'center' },
                            children: jsxs('div', { style: { display: 'inline-flex', gap: 6 }, children: [
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--view',
                                title: 'Preview Proposal',
                                'aria-label': 'Preview Proposal',
                                onClick: (e) => { e.stopPropagation(); openPropagationDetail(prop); },
                                children: jsx(Icon, { name: 'eye' })
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--edit',
                                title: 'Edit Proposal',
                                'aria-label': 'Edit Proposal',
                                onClick: (e) => { e.stopPropagation(); openEditPropagation(prop); },
                                children: jsx(Icon, { name: 'edit' })
                              }),
                              jsx('button', {
                                type: 'button',
                                className: 'action-btn action-btn--delete',
                                title: 'Delete Proposal',
                                'aria-label': 'Delete Proposal',
                                onClick: (e) => { e.stopPropagation(); deletePropagationRow(prop); },
                                children: jsx(Icon, { name: 'trash' })
                              })
                            ] })
                          })
                        ]
                      }, prop._id || prop.propagationNumber)
                    ) : [jsx('tr', { key: 'empty', className: 'cd-empty-row', children: jsx('td', { colSpan: 11, className: 'cd-empty-td', children: jsx(EmptyState, { icon: 'deals', title: search ? `No proposals match "${search}"` : 'No proposals in this status', text: 'Try selecting a different filter option or clear your search query.' }) }) })]
                  })
                ]
              })
            }),
            paged.pager
          ]
        })
      })    ]
  });
}

// ==========================================================================
// 5. COMMISSIONS CALCULATOR VIEW (PRESERVED)
// ==========================================================================
const REP_EARNINGS = {};
function CommissionsView() {
  const state = useGlobalState();
  const scopeRef = useScopeRef();
  const [sortMode, setSortMode] = useState('earned');

  const reps = state.users
    .filter(u => u.quota > 0)
    .map(user => {
      const won = (REP_EARNINGS[user.id] ?? 0) +
        state.deals.filter(d => d.stage === 'won' && d.owner === user.id && d.close >= '2026-01-01').reduce((a, b) => a + b.value, 0);
      const rate = calcRepRate(user);
      return { u: user, won, rate, earned: won * rate, att: (won / user.quota) * 100 };
    })
    .sort((a, b) => (sortMode === 'earned' ? b.earned - a.earned : b.att - a.att));

  const topRep = reps[0];
  const totalEarned = reps.reduce((a, b) => a + b.earned, 0);
  if (!topRep) {
    return jsx(EmptyState, { icon: 'finance', title: 'No quota reps', text: 'Commission standings appear once sales reps with quotas are loaded.' });
  }

  return jsxs('div', {
    ref: scopeRef,
    children: [
      jsxs('div', {
        className: 'fi-comm-top',
        children: [
          jsxs('section', {
            className: 'card fi-leader',
            'data-card': '',
            'data-tone': topRep.u.tone,
            children: [
              jsxs('span', { className: 'fi-leader__tag', children: [jsx(Icon, { name: 'trophy' }), 'Top earner · 2026'] }),
              jsxs('div', {
                className: 'row',
                style: { gap: 14, marginTop: 12 },
                children: [
                  jsx(UserAvatar, { name: topRep.u.name, tone: topRep.u.tone, size: 54 }),
                  jsxs('span', { className: 'li__main', children: [jsx('b', { className: 'fi-leader__name', children: topRep.u.name }), jsx('small', { children: topRep.u.role })] })
                ]
              }),
              jsx(AnimatedNumber, { className: 'fi-leader__fig', value: topRep.earned, fmt: formatCurrency }),
              jsxs('span', { className: 'fi-leader__meta', children: [`on `, formatCurrency(topRep.won), ` won · `, Math.round(topRep.rate * 100), `% rate`] })
            ]
          }),
          jsxs(Card, {
            title: 'Team earnings',
            sub: 'Commission earned this year, every rep',
            children: [
              jsxs('div', {
                className: 'fi-total',
                children: [
                  jsx(AnimatedNumber, { value: totalEarned, fmt: formatCurrency, className: 'fi-total__fig' }),
                  jsxs('span', { className: 'muted', children: [`earned across `, reps.length, ` reps`] })
                ]
              }),
              jsxs('p', {
                className: 'fi-rule',
                children: [
                  jsx(Icon, { name: 'help' }),
                  'Account executives earn 5% and sales development 3% of won value owned, paid on the 5th of the next month.'
                ]
              })
            ]
          })
        ]
      }),
      jsx(Card, {
        title: 'By rep',
        sub: 'Earned, won value and quota attainment',
        tools: jsx(SelectField, {
          label: 'Sort',
          value: sortMode,
          onChange: setSortMode,
          options: [{ id: 'earned', label: 'Earned' }, { id: 'quota', label: 'Quota' }]
        }),
        children: jsx('div', {
          className: 'fi-reps',
          children: reps.map(item =>
            jsxs('div', {
              key: item.u.id,
              className: 'fi-rep',
              'data-row': '',
              children: [
                jsx(RadialProgress, {
                  value: Math.min(100, item.att),
                  size: 54,
                  stroke: 6,
                  tone: item.att >= 80 ? 'teal' : item.att >= 50 ? 'cobalt' : 'amber',
                  children: jsx('b', { className: 'fi-rep__pct', children: `${Math.round(item.att)}%` })
                }),
                jsxs('span', {
                  className: 'li__main',
                  children: [
                    jsx('b', { children: item.u.name }),
                    jsxs('small', { children: [formatCompactCurrency(item.won), ' of ', formatCompactCurrency(item.u.quota), ' · ', Math.round(item.rate * 100), '%'] })
                  ]
                }),
                jsx('div', {
                  className: 'fi-rep__bar',
                  children: jsx(ProgressBar, { value: (item.earned / reps[0].earned) * 100, tone: 'cobalt', label: `${item.u.name} earned` })
                }),
                jsx('b', { className: 'fi-rep__v', children: formatCurrency(item.earned) })
              ]
            }, item.u.id)
          )
        })
      })
    ]
  });
}

// ==========================================================================
// 6. CREATE STATUTORY TAX INVOICE MODAL (CLEAN NON-STATIC SCHEMA)
// ==========================================================================
// ===========================================================================
// Full-page INVOICE BUILDER (create + edit): client selection, invoice details, GST option,
// tabular line items, totals, company / bank / signatory blocks and a template tab.
// ===========================================================================
const IB_GSTIN_RX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const IB_PAN_RX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IB_EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IB_DESIGNATIONS = ['Authorised Signatory', 'Proprietor', 'Managing Director', 'Partner', 'Director'];

const focusFirstFieldError = (errsMap, rootSelector = '.inv-editor, .modal, .drawer') => {
  const keys = Object.keys(errsMap || {}).filter((k) => errsMap[k]);
  if (!keys.length) return;
  requestAnimationFrame(() => {
    setTimeout(() => {
      const root = document.querySelector(rootSelector) || document;
      let target = null;
      for (const k of keys) {
        target = root.querySelector(`[data-err-key="${k}"]`);
        if (target) break;
      }
      if (!target) target = root.querySelector('.field.is-bad, .is-bad[aria-invalid="true"]');
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const ctl = target.matches('input, select, textarea') ? target : target.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
      if (ctl && typeof ctl.focus === 'function') {
        try { ctl.focus({ preventScroll: true }); } catch {}
      }
    }, 45);
  });
};

function InvoiceBuilderPage({ invoice, onClose }) {
  const editing = Boolean(invoice);
  const { activeBranch, defaultBranch } = useBranch();
  const initBr = activeBranch && activeBranch !== 'All Branches' ? activeBranch : (defaultBranch || '');
  const ymd = (d) => d.toISOString().slice(0, 10);
  const [tab, setTab] = useState('form');
  const [clients, setClients] = useState([]);
  const [senders, setSenders] = useState([]);
  const [banks, setBanks] = useState([]);
  const [slabs, setSlabs] = useState([]);
  const [clientProjects, setClientProjects] = useState([]);
  const [dfltRate, setDfltRate] = useState(null);
  const [nextNo, setNextNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [errs, setErrs] = useState({});
  const [openSec, setOpenSec] = useState({ company: false, bank: false, sign: false });
  // saved profile chosen => view only; '__manual' => editable
  const [senderSel, setSenderSel] = useState(editing ? (invoice?.senderProfileId || '') : '');
  const [bankSel, setBankSel] = useState(editing ? (invoice?.bankProfileId || '') : '');
  const lockS = Boolean(senderSel) && senderSel !== '__manual';
  const lockB = Boolean(bankSel) && bankSel !== '__manual';
  const toggleSec = (k) => setOpenSec((s) => ({ ...s, [k]: !s[k] }));
  const normAccountType = (v) => (/^sav/i.test(String(v || '').trim()) ? 'Savings' : (/^cur/i.test(String(v || '').trim()) ? 'Current' : String(v || '').trim()));
  const [f, setF] = useState(() => {
    const inv = invoice || {};
    const bd = inv.bankDetails || {};
    const normCat = String(inv.gstCategory || '').trim().toUpperCase();
    const normType = String(inv.gstType || '').replace(/\s+/g, '').toUpperCase();
    const normDisc = String(inv.discountType || '').trim().toLowerCase();
    return {
      clientMode: inv.clientMode === 'manual' ? 'manual' : (inv.clientId ? 'registered' : (editing ? 'manual' : 'registered')),
      invoiceNumber: inv.invoiceNumber || '',
      clientId: inv.clientId || '',
      crmBranch: inv.branch || '',
      clientName: inv.clientName || '', clientEmail: inv.clientEmail || '', clientPhone: inv.clientPhone || '',
      buyerGstin: inv.buyerGstin || '', buyerPan: inv.buyerPan || '', buyerAddress: inv.buyerAddress || '',
      projectId: inv.projectId || '',
      projectName: inv.projectName || '',
      title: inv.title || '',
      issueDate: inv.issueDate || '',
      dueDate: inv.dueDate || '',
      gstOption: editing ? (normCat === 'B2B' ? 'B2B' : normCat === 'B2C' ? 'B2C' : 'NOGST') : '',
      regime: editing ? ((normType === 'CGST+SGST' || normType === 'INTRA') ? 'INTRA' : ((normType === 'IGST' || normType === 'INTER') ? 'INTER' : '')) : '',
      gstTaxRateId: inv.gstTaxRateId ? String(inv.gstTaxRateId) : '',
      gstRate: editing && inv.gstRate !== undefined ? Number(inv.gstRate) : '',
      hsn: inv.hsn || '',
      items: Array.isArray(inv.items) && inv.items.length
        ? inv.items.map((it) => ({ description: it.description || '', price: it.price, qty: it.qty, hsn: it.hsn || inv.hsn || '' }))
        : [{ description: '', price: '', qty: '', hsn: '' }],
      discountType: editing ? (normDisc === 'percentage' ? 'percent' : (normDisc || 'none')) : '', discountValue: inv.discountValue ? String(inv.discountValue) : '',
      advanceAmount: inv.advanceAmount ? String(inv.advanceAmount) : '', advanceDate: inv.advanceDate ? String(inv.advanceDate).slice(0, 10) : '',
      companyName: inv.companyName || '', companyTagline: inv.companyTagline || '', companyContactPerson: inv.companyContactPerson || '',
      companyEmail: inv.companyEmail || '', companyPhone: inv.companyPhone || '', companyGst: inv.companyGst || '', companyPan: inv.companyPan || '',
      companyAddress: inv.companyAddress || '', companyLogo: inv.companyLogo || '',
      bankName: bd.bankName || '', accountName: bd.accountName || '', accountType: normAccountType(bd.accountType), accountNumber: bd.accountNumber || '',
      ifsc: bd.ifsc || '', branch: bd.branch || '', upiId: bd.upiId || '', bankAddress: bd.bankAddress || '', qrCode: bd.qrCode || '',
      signatoryName: inv.signatoryName || '', signatoryDesignation: inv.signatoryDesignation || '', signatorySeal: inv.signatorySeal || ''
    };
  });
  const set = (patch) => {
    setF((p) => ({ ...p, ...patch }));
    const keys = Object.keys(patch || {});
    if (keys.length) {
      setErrs((prev) => {
        if (!prev || !Object.keys(prev).length) return prev;
        const next = { ...prev };
        for (const k of keys) delete next[k];
        if ('gstOption' in patch) delete next.buyerGstin;
        if ('discountType' in patch) delete next.discountValue;
        if ('clientMode' in patch) { delete next.clientId; delete next.clientName; }
        return next;
      });
    }
  };
  const setItem = (i, k, v) => {
    setF((p) => ({ ...p, items: p.items.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)) }));
    setErrs((prev) => {
      if (!prev || !Object.keys(prev).length) return prev;
      const next = { ...prev };
      delete next[`item_${i}_${k}`];
      delete next.items;
      return next;
    });
  };
  const addItem = () => setF((p) => ({ ...p, items: [...p.items, { description: '', price: '', qty: '', hsn: p.hsn || '' }] }));
  const removeItem = (i) => setF((p) => (p.items.length > 1 ? { ...p, items: p.items.filter((_, idx) => idx !== i) } : p));

  // ---- load clients, profiles, slabs and defaults ----
  useEffect(() => {
    let alive = true;
    (async () => {
      const get = async (u) => { try { const r = await fetch(u); return await r.json(); } catch (e) { return {}; } };
      const [c, sp, bp, gr, st, nn] = await Promise.all([
        get('/api/clients'), get('/api/settings-profiles?type=invoiceSender'), get('/api/settings-profiles?type=bankDetails'),
        get('/api/gst-rates'), get('/api/settings'), editing ? Promise.resolve({}) : get('/api/invoices/next-number')
      ]);
      if (!alive) return;
      const clientList = c.data || [];
      setClients(clientList);
      if (editing) {
        setF((p) => {
          if (p.clientMode === 'manual') return p;
          const matchedClient = clientList.find((x) =>
            (p.clientId && (String(x.clientId || '') === String(p.clientId) || String(x._id || '') === String(p.clientId))) ||
            (!p.clientId && invoice?.clientMode !== 'manual' && p.clientName && (String(x.company || x.name || '').trim().toLowerCase() === String(p.clientName).trim().toLowerCase()))
          );
          if (matchedClient) {
            return { ...p, clientMode: 'registered', clientId: matchedClient.clientId || matchedClient._id };
          }
          return p.clientMode === 'registered' ? { ...p, clientMode: 'manual', clientId: '' } : p;
        });
      }
      const spList = sp.data || [];
      const bpList = bp.data || [];
      const slabList = gr.data || [];
      setSenders(spList); setBanks(bpList); setSlabs(slabList);
      const activeSlabs = slabList.filter((x) => x.status !== 'Inactive');
      const defSlab = activeSlabs.find((x) => x.isDefault) || activeSlabs[0] || null;
      const ds = spList.find((x) => x.isDefault);
      const db = bpList.find((x) => x.isDefault);
      if (nn && nn.nextNumber) {
        setNextNo(nn.nextNumber);
        if (!editing) setF((p) => (p.invoiceNumber ? p : { ...p, invoiceNumber: nn.nextNumber }));
      }
      const s = (st.data && st.data.invoiceSender) || {};
      const b = (st.data && st.data.bankDetails) || {};
      const g = (st.data && st.data.gstSettings) || {};
      const dsData = (ds && ds.data && (ds.data.companyName || ds.data.companyEmail || ds.data.companyGst)) ? ds.data : s;
      const dbData = (db && db.data && (db.data.bankName || db.data.accountNumber || db.data.ifsc)) ? db.data : b;

      let matchedSender = null;
      let matchedBank = null;
      if (!editing) {
        matchedSender = ds && String(dsData.companyName || '').trim() ? ds : null;
        matchedBank = db && String(dbData.bankName || dbData.accountNumber || '').trim() ? db : null;
        setSenderSel(matchedSender ? matchedSender._id : '__manual');
        setBankSel(matchedBank ? matchedBank._id : '__manual');
      } else {
        const inv = invoice || {};
        const normS = (v) => String(v || '').trim().toLowerCase();
        if (inv.senderProfileId === '__manual') {
          setSenderSel('__manual');
        } else if (inv.senderProfileId && spList.some((x) => x._id === inv.senderProfileId)) {
          matchedSender = spList.find((x) => x._id === inv.senderProfileId);
          setSenderSel(matchedSender._id);
        } else if (!normS(inv.companyName) && ds && String(dsData.companyName || '').trim()) {
          matchedSender = ds;
          setSenderSel(ds._id);
        } else {
          const orderedSenders = ds ? [ds, ...spList.filter((x) => x._id !== ds._id)] : spList;
          matchedSender = orderedSenders.find((x) => {
            const d = x.data || {};
            if (!normS(d.companyName) || normS(d.companyName) !== normS(inv.companyName)) return false;
            if (normS(inv.companyEmail) && normS(d.companyEmail) && normS(d.companyEmail) !== normS(inv.companyEmail)) return false;
            if (normS(inv.companyGst) && normS(d.companyGst) && normS(d.companyGst) !== normS(inv.companyGst)) return false;
            return true;
          }) || null;
          setSenderSel(matchedSender ? matchedSender._id : '__manual');
        }

        const bd = inv.bankDetails || {};
        if (inv.bankProfileId === '__manual') {
          setBankSel('__manual');
        } else if (inv.bankProfileId && bpList.some((x) => x._id === inv.bankProfileId)) {
          matchedBank = bpList.find((x) => x._id === inv.bankProfileId);
          setBankSel(matchedBank._id);
        } else if (!normS(bd.bankName) && !normS(bd.accountNumber) && db && String(dbData.bankName || dbData.accountNumber || '').trim()) {
          matchedBank = db;
          setBankSel(db._id);
        } else {
          const orderedBanks = db ? [db, ...bpList.filter((x) => x._id !== db._id)] : bpList;
          matchedBank = orderedBanks.find((x) => {
            const d = x.data || {};
            if (normS(bd.accountNumber) && normS(d.accountNumber)) {
              if (normS(d.accountNumber) !== normS(bd.accountNumber)) return false;
              if (normS(bd.ifsc) && normS(d.ifsc) && normS(d.ifsc) !== normS(bd.ifsc)) return false;
              return true;
            }
            return Boolean(normS(bd.bankName) && normS(d.bankName) === normS(bd.bankName) && (!normS(bd.ifsc) || !normS(d.ifsc) || normS(d.ifsc) === normS(bd.ifsc)));
          }) || null;
          setBankSel(matchedBank ? matchedBank._id : '__manual');
        }
      }

      if (Number(g.defaultGstRate) > 0) setDfltRate(Number(g.defaultGstRate));
      const fillS = (matchedSender && matchedSender.data) ? matchedSender.data : dsData;
      const fillB = (matchedBank && matchedBank.data) ? matchedBank.data : dbData;
      // Blank company / bank / signatory fields start from the matched or default profiles (new and legacy invoices alike).
      {
        setF((p) => {
          const matchedEditSlab = editing
            ? slabList.find((s) =>
                (p.gstTaxRateId && String(s._id) === String(p.gstTaxRateId)) ||
                (!p.gstTaxRateId && p.hsn && String(s.hsnCode || '').trim() === String(p.hsn).trim()) ||
                (!p.gstTaxRateId && Number(p.gstRate) > 0 && Number(s.gstRate) === Number(p.gstRate) && s.isDefault)
              )
            : defSlab;
          return {
            ...p,
            ...(matchedEditSlab && !p.gstTaxRateId ? { gstTaxRateId: String(matchedEditSlab._id) } : {}),
            ...(editing ? {} : {
              gstRate: defSlab ? Number(defSlab.gstRate) : p.gstRate,
              hsn: g.defaultHsn || (defSlab ? defSlab.hsnCode : '') || p.hsn,
              items: p.items.map((it) => (it.description || it.price ? it : { ...it, hsn: g.defaultHsn || (defSlab ? defSlab.hsnCode : '') || it.hsn }))
            }),
            companyName: p.companyName || fillS.companyName || '', companyTagline: p.companyTagline || fillS.companyTagline || '',
          companyContactPerson: p.companyContactPerson || fillS.companyContactPerson || '', companyEmail: p.companyEmail || fillS.companyEmail || '',
          companyPhone: p.companyPhone || fillS.companyPhone || '', companyGst: p.companyGst || fillS.companyGst || '', companyPan: p.companyPan || fillS.companyPan || '',
          companyAddress: p.companyAddress || fillS.companyAddress || '', companyLogo: p.companyLogo || fillS.companyLogo || '',
          bankName: p.bankName || fillB.bankName || '', accountName: p.accountName || fillB.accountName || '',
          accountType: p.accountType || normAccountType(fillB.accountType),
          accountNumber: p.accountNumber || fillB.accountNumber || '', ifsc: p.ifsc || fillB.ifsc || '', branch: p.branch || fillB.branch || '',
          upiId: p.upiId || fillB.upiId || '', bankAddress: p.bankAddress || fillB.bankAddress || '', qrCode: p.qrCode || fillB.qrCode || '',
          signatoryName: p.signatoryName || fillS.signatoryName || '',
          signatoryDesignation: p.signatoryDesignation || fillS.signatoryDesignation || '',
          signatorySeal: p.signatorySeal || fillS.signatorySeal || ''
          };
        });
      }
    })();
    return () => { alive = false; };
  }, []);

  useLiveSync(() => {
    const get = async (u) => { try { const r = await fetch(u); return await r.json(); } catch (e) { return {}; } };
    Promise.all([
      get('/api/clients'),
      get('/api/settings-profiles?type=invoiceSender'),
      get('/api/settings-profiles?type=bankDetails'),
      get('/api/gst-rates')
    ]).then(([c, sp, bp, gr]) => {
      if (Array.isArray(c.data)) setClients(c.data);
      if (Array.isArray(sp.data)) setSenders(sp.data);
      if (Array.isArray(bp.data)) setBanks(bp.data);
      if (Array.isArray(gr.data)) setSlabs(gr.data);
    }).catch(() => {});
  }, ['clients', 'settings-profiles', 'gst-rates', 'settings']);

  // ---- derived values ----
  const noGst = !f.gstOption || f.gstOption === 'NOGST';
  const gstCategory = f.gstOption === 'NOGST' ? (invoice && invoice.gstCategory === 'Export LUT' ? 'Export LUT' : 'N/A') : (f.gstOption || 'N/A');
  const gstType = noGst ? (gstCategory === 'Export LUT' ? 'Export LUT' : 'Exempted') : (f.regime === 'INTRA' ? 'CGST+SGST' : 'IGST');
  const selectedSlab = slabs.find((s) => String(s._id) === String(f.gstTaxRateId || ''));
  const gstRate = noGst ? 0 : (selectedSlab ? Number(selectedSlab.gstRate) : (f.gstRate !== '' && f.gstRate !== null && f.gstRate !== undefined ? Number(f.gstRate) : (editing ? (Number(invoice.gstRate) > 0 ? Number(invoice.gstRate) : (dfltRate || 0)) : (dfltRate || 0))));
  const lineTotal = (it) => (Number(it.price) || 0) * (Number(it.qty) || 0);
  const subtotal = f.items.reduce((s, it) => s + lineTotal(it), 0);
  const dVal = Number(f.discountValue) || 0;
  const discountAmount = f.discountType === 'percent' ? Math.round(Math.min(subtotal, subtotal * dVal / 100) * 100) / 100 : f.discountType === 'flat' ? Math.round(Math.min(subtotal, dVal) * 100) / 100 : 0;
  const taxable = subtotal - discountAmount;
  const taxRatio = subtotal > 0 ? taxable / subtotal : 1;
  const gstAmount = Math.round((taxable * gstRate) / 100);
  const totalAmount = taxable + gstAmount;
  const advAmount = Math.max(0, Number(f.advanceAmount) || 0);
  const prevAdv = editing ? Math.max(0, Number(invoice.advanceAmount || 0)) : 0;
  const otherPaid = editing ? Math.max(0, Number(invoice.paidAmount || 0) - prevAdv) : 0;
  const totalPaidPreview = Math.round((otherPaid + advAmount) * 100) / 100;
  const balanceDue = Math.max(0, Math.round((totalAmount - totalPaidPreview) * 100) / 100);
  const fmt2 = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const regimeLabel = !f.gstOption ? 'Select GST' : (noGst ? 'No GST' : (f.regime === 'INTRA' ? 'CGST+SGST' : (f.regime === 'INTER' ? 'IGST' : 'Select regime')));

  // ---- registered client / profile pickers ----
  const pickClient = (id) => {
    const c = clients.find((x) => (x.clientId || x._id) === id);
    if (!c) { set({ clientId: '', clientName: '', clientEmail: '', clientPhone: '', buyerGstin: '', buyerPan: '', buyerAddress: '', projectId: '', projectName: '' }); return; }
    set({
      clientId: id, clientName: c.company || c.name || '', clientEmail: c.email || '', clientPhone: c.phone || '',
      buyerGstin: c.gstNumber || '', buyerPan: c.panNumber || '', buyerAddress: [c.address, c.city].filter(Boolean).join(', '), projectId: '', projectName: '',
      ...(c.branch ? { crmBranch: c.branch } : {})
    });
  };
  const selectedClient = clients.find((x) => (x.clientId || x._id) === f.clientId);
  useEffect(() => {
    if (!f.clientId) { setClientProjects([]); return undefined; }
    let alive = true;
    const localProjs = (selectedClient && Array.isArray(selectedClient.projects)) ? selectedClient.projects : [];
    setClientProjects(localProjs);
    const loadProjects = async () => {
      try {
        const res = await fetch(`/api/clients/${encodeURIComponent(f.clientId)}/lists/projects`);
        const json = await res.json();
        if (alive && res.ok && Array.isArray(json?.data)) {
          setClientProjects(json.data);
          setF((p) => {
            if (p.projectId || !p.projectName) return p;
            const match = json.data.find((pr) => String(pr.title || '').trim().toLowerCase() === String(p.projectName).trim().toLowerCase());
            return match ? { ...p, projectId: match.id || '', projectName: match.title || p.projectName } : p;
          });
        }
      } catch {}
    };
    loadProjects();
    window.addEventListener('focus', loadProjects);
    return () => { alive = false; window.removeEventListener('focus', loadProjects); };
  }, [f.clientId, clients.length]);
  const pickSender = (id) => {
    setSenderSel(id);
    setErrs((prev) => {
      if (!prev || !Object.keys(prev).length) return prev;
      const next = { ...prev };
      delete next.companyName; delete next.companyEmail; delete next.companyGst; delete next.companyPan;
      return next;
    });
    if (id === '__manual') { set({ companyName: '', companyTagline: '', companyContactPerson: '', companyEmail: '', companyPhone: '', companyGst: '', companyPan: '', companyAddress: '', companyLogo: '', signatoryName: '', signatoryDesignation: '', signatorySeal: '' }); return; }
    const s = senders.find((x) => x._id === id); if (!s) return; const d = s.data || {};
    set({ companyName: d.companyName || '', companyTagline: d.companyTagline || '', companyContactPerson: d.companyContactPerson || '', companyEmail: d.companyEmail || '',
      companyPhone: d.companyPhone || '', companyGst: d.companyGst || '', companyPan: d.companyPan || '', companyAddress: d.companyAddress || '', companyLogo: d.companyLogo || '',
      signatoryName: d.signatoryName || f.signatoryName, signatoryDesignation: d.signatoryDesignation || f.signatoryDesignation, signatorySeal: d.signatorySeal || f.signatorySeal });
  };
  const pickBank = (id) => {
    setBankSel(id);
    if (id === '__manual') { set({ bankName: '', accountName: '', accountType: '', accountNumber: '', ifsc: '', branch: '', upiId: '', bankAddress: '', qrCode: '' }); return; }
    const s = banks.find((x) => x._id === id); if (!s) return; const d = s.data || {};
    set({ bankName: d.bankName || '', accountName: d.accountName || '', accountType: normAccountType(d.accountType), accountNumber: d.accountNumber || '', ifsc: d.ifsc || '',
      branch: d.branch || '', upiId: d.upiId || '', bankAddress: d.bankAddress || '', qrCode: d.qrCode || '' });
  };

  // ---- save ----
  const fillAutoInvoiceNumber = async () => {
    try {
      const r = await fetch('/api/invoices/next-number');
      const j = await r.json();
      if (j && j.nextNumber) {
        setNextNo(j.nextNumber);
        set({ invoiceNumber: j.nextNumber });
        return;
      }
    } catch {}
    if (nextNo) set({ invoiceNumber: nextNo });
  };

  const save = async () => {
    const nextErrs = {};
    if (!String(f.invoiceNumber || '').trim()) nextErrs.invoiceNumber = 'Invoice number is required';
    if (!f.clientName.trim()) {
      if (f.clientMode === 'registered') nextErrs.clientId = 'Select a billed client';
      else nextErrs.clientName = 'Enter the client / buyer name';
    }
    const brErr = window.TesslyBranch ? window.TesslyBranch.validate(f.crmBranch, { allowAll: false }) : (String(f.crmBranch || '').trim() ? '' : 'Branch is required');
    if (brErr) nextErrs.crmBranch = brErr;
    if (!f.issueDate) nextErrs.issueDate = 'Issue date is required';
    if (!f.dueDate) nextErrs.dueDate = 'Due date is required';
    else if (f.issueDate && f.dueDate < f.issueDate) nextErrs.dueDate = 'Due date cannot be earlier than the issue date';
    if (!f.gstOption) nextErrs.gstOption = 'Select a GST invoicing option';
    if ((f.gstOption === 'B2B' || f.gstOption === 'B2C') && !f.regime) nextErrs.regime = 'Select a tax regime / type';
    if (f.gstOption !== 'NOGST') {
      if (f.gstOption === 'B2B' && !f.buyerGstin.trim()) {
        if (f.clientMode === 'registered') nextErrs.clientId = nextErrs.clientId || 'Selected client is missing a Buyer GSTIN (required for B2B)';
        else nextErrs.buyerGstin = 'Buyer GSTIN is required for a B2B invoice';
      } else if (f.buyerGstin.trim() && !IB_GSTIN_RX.test(f.buyerGstin.trim().toUpperCase())) {
        nextErrs.buyerGstin = 'Buyer GSTIN must be a valid 15-character GSTIN';
      }
      if (f.buyerPan.trim() && !IB_PAN_RX.test(f.buyerPan.trim().toUpperCase())) nextErrs.buyerPan = 'Buyer PAN must be a valid 10-character PAN';
    }
    if (f.clientEmail.trim() && !IB_EMAIL_RX.test(f.clientEmail.trim())) nextErrs.clientEmail = 'Client email is not valid';

    const rows = f.items.filter((it) => it.description.trim() || Number(it.price) > 0);
    if (!rows.length) {
      nextErrs.items = 'Add at least one line item with a description and price';
      nextErrs.item_0_description = 'Required';
      nextErrs.item_0_price = 'Required';
    } else {
      f.items.forEach((it, idx) => {
        if (!it.description.trim() && !(Number(it.price) > 0)) return;
        if (!it.description.trim()) {
          nextErrs[`item_${idx}_description`] = 'Description is required';
          nextErrs.items = nextErrs.items || 'Every line item needs a description';
        }
        if (!(Number(it.price) >= 0)) {
          nextErrs[`item_${idx}_price`] = 'Must be 0 or more';
          nextErrs.items = nextErrs.items || 'Price and quantity must be zero or more';
        }
        if (!(Number(it.qty) >= 0)) {
          nextErrs[`item_${idx}_qty`] = 'Must be 0 or more';
          nextErrs.items = nextErrs.items || 'Price and quantity must be zero or more';
        }
      });
    }

    if (f.discountType === 'percent' || f.discountType === 'flat') {
      if (f.discountValue === '' || !(Number(f.discountValue) >= 0)) nextErrs.discountValue = 'Enter a valid discount value';
      else if (f.discountType === 'percent' && Number(f.discountValue) > 100) nextErrs.discountValue = 'Discount percentage cannot exceed 100';
    }
    const items = rows.map((it, i) => ({ sNo: i + 1, description: it.description.trim(), hsn: it.hsn || f.hsn, price: Number(it.price) || 0, qty: Number(it.qty) || 0, total: lineTotal(it) }));
    const sub = items.reduce((s, it) => s + it.total, 0);
    if (f.discountType === 'flat' && Number(f.discountValue) > sub) nextErrs.discountValue = 'Discount cannot be greater than the subtotal';
    const previewDisc = f.discountType === 'percent' ? Math.round(Math.min(sub, sub * (Number(f.discountValue) || 0) / 100) * 100) / 100 : f.discountType === 'flat' ? Math.round(Math.min(sub, Number(f.discountValue) || 0) * 100) / 100 : 0;
    const previewGst = noGst ? 0 : Math.round(((sub - previewDisc) * gstRate) / 100);
    const previewTotal = sub - previewDisc + previewGst;
    if (f.advanceAmount !== '' && !(Number(f.advanceAmount) >= 0)) nextErrs.advanceAmount = 'Enter a valid advance amount';
    else if (otherPaid + Math.max(0, Number(f.advanceAmount) || 0) > previewTotal + 0.001) nextErrs.advanceAmount = 'Advance + paid cannot exceed total amount';
    if (String(f.advanceDate || '').trim() && !/^\d{4}-\d{2}-\d{2}$/.test(String(f.advanceDate).trim())) nextErrs.advanceDate = 'Enter a valid advance date';

    if (!f.companyName.trim()) nextErrs.companyName = 'Company / issuer name is required';
    if (f.companyEmail.trim() && !IB_EMAIL_RX.test(f.companyEmail.trim())) nextErrs.companyEmail = 'Company email is not valid';
    if (f.gstOption !== 'NOGST') {
      if (f.companyGst.trim() && !IB_GSTIN_RX.test(f.companyGst.trim().toUpperCase())) nextErrs.companyGst = 'Company GSTIN must be a valid 15-character GSTIN';
      if (f.companyPan.trim() && !IB_PAN_RX.test(f.companyPan.trim().toUpperCase())) nextErrs.companyPan = 'Company PAN must be a valid 10-character PAN';
    }

    if (Object.keys(nextErrs).length) {
      setErrs(nextErrs);
      if (tab !== 'form') setTab('form');
      if (nextErrs.companyName || nextErrs.companyEmail || nextErrs.companyGst || nextErrs.companyPan) {
        setOpenSec((s) => ({ ...s, company: true }));
        if (lockS) setSenderSel('__manual');
      }
      focusFirstFieldError(nextErrs, '.inv-editor');
      return false;
    }
    setErrs({});
    const gst = Math.round(((sub - discountAmount) * gstRate) / 100);
    const common = {
      invoiceNumber: String(f.invoiceNumber || '').trim(),
      clientMode: f.clientMode, clientId: f.clientMode === 'registered' ? f.clientId : '', clientName: f.clientName.trim(), clientEmail: f.clientEmail.trim(), clientPhone: f.clientPhone.trim(),
      branch: f.crmBranch.trim(),
      buyerGstin: f.gstOption === 'NOGST' ? '' : f.buyerGstin.trim().toUpperCase(),
      buyerPan: f.gstOption === 'NOGST' ? '' : f.buyerPan.trim().toUpperCase(),
      buyerAddress: f.buyerAddress.trim(), projectId: f.clientMode === 'registered' ? (f.projectId || '') : '', projectName: f.projectName,
      title: f.title.trim() || (items[0] && items[0].description) || 'Invoice', issueDate: f.issueDate, dueDate: f.dueDate, gstCategory, gstType, gstTaxRateId: noGst ? null : (f.gstTaxRateId || null), gstRate, hsn: f.hsn, items,
      discountType: (f.discountType === 'percent' || f.discountType === 'flat') ? f.discountType : 'none', discountValue: (f.discountType === 'percent' || f.discountType === 'flat') ? (Number(f.discountValue) || 0) : 0,
      advanceAmount: Math.max(0, Number(f.advanceAmount) || 0), advanceDate: String(f.advanceDate || '').trim(),
      companyName: f.companyName.trim(), companyTagline: f.companyTagline.trim(), companyContactPerson: f.companyContactPerson.trim(), companyEmail: f.companyEmail.trim(),
      companyPhone: f.companyPhone.trim(),
      companyGst: f.gstOption === 'NOGST' ? '' : f.companyGst.trim().toUpperCase(),
      companyPan: f.gstOption === 'NOGST' ? '' : f.companyPan.trim().toUpperCase(),
      companyAddress: f.companyAddress.trim(), companyLogo: f.companyLogo,
      signatoryName: f.signatoryName.trim(), signatoryDesignation: f.signatoryDesignation.trim(), signatorySeal: f.signatorySeal,
      senderProfileId: senderSel || '', bankProfileId: bankSel || '',
      bankDetails: { bankName: f.bankName.trim(), accountName: f.accountName.trim(), accountType: f.accountType, accountNumber: f.accountNumber.trim(), ifsc: f.ifsc.trim().toUpperCase(),
        branch: f.branch.trim(), upiId: f.upiId.trim(), bankAddress: f.bankAddress.trim(), qrCode: f.qrCode }
    };
    const nextTotal = sub - discountAmount + gst;
    const nextPaid = Math.round((otherPaid + Math.max(0, Number(f.advanceAmount) || 0)) * 100) / 100;
    const nextBalance = Math.max(0, Math.round((nextTotal - nextPaid) * 100) / 100);
    const payload = editing ? common : { ...common, subtotal: sub, gstRate, gstAmount: gst, totalAmount: nextTotal, paidAmount: nextPaid, balance: nextBalance, status: (nextTotal > 0 && nextBalance === 0) ? 'Paid' : (nextPaid > 0 ? 'Partially Paid' : 'Sent') };
    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/invoices/${invoice._id}` : '/api/invoices', { method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await res.json();
      if (res.ok && j.success !== false) { toast(editing ? `Invoice ${(j.data || {}).invoiceNumber || ''} updated` : `Invoice ${(j.data || {}).invoiceNumber || ''} created`, { icon: 'check' }); onClose(true); }
      else {
        if (j.message && /invoice number/i.test(j.message)) setErrs((prev) => ({ ...prev, invoiceNumber: j.message }));
        toast(j.message || 'Could not save the invoice', { icon: 'alert' });
      }
    } catch (e) { toast('Error saving invoice: ' + e.message, { icon: 'alert' }); }
    finally { setSaving(false); }
  };

  // ---- template tab: inline editing hooks ----
  const draft = {
    ...(invoice || {}),
    invoiceNumber: String(f.invoiceNumber || '').trim() || (invoice ? invoice.invoiceNumber : (nextNo || 'INV-AUTO')),
    clientName: f.clientName, clientEmail: f.clientEmail, clientPhone: f.clientPhone,
    buyerGstin: f.gstOption === 'NOGST' ? '' : f.buyerGstin, buyerPan: f.gstOption === 'NOGST' ? '' : f.buyerPan, buyerAddress: f.buyerAddress,
    title: f.title, issueDate: f.issueDate, dueDate: f.dueDate, gstCategory, gstType, hsn: f.hsn,
    items: f.items.map((it, i) => ({ sNo: i + 1, description: it.description, hsn: it.hsn || f.hsn, price: Number(it.price) || 0, qty: Number(it.qty) || 0, total: lineTotal(it) })),
    subtotal, discountType: f.discountType, discountValue: Number(f.discountValue) || 0, discountAmount, gstRate, gstAmount, totalAmount, advanceAmount: advAmount, advanceDate: String(f.advanceDate || '').trim(), paidAmount: totalPaidPreview, balance: balanceDue,
    companyName: f.companyName, companyAddress: f.companyAddress,
    companyGst: f.gstOption === 'NOGST' ? '' : f.companyGst, companyPan: f.gstOption === 'NOGST' ? '' : f.companyPan,
    companyEmail: f.companyEmail, companyPhone: f.companyPhone, companyLogo: f.companyLogo,
    signatoryName: f.signatoryName, signatoryDesignation: f.signatoryDesignation, signatorySeal: f.signatorySeal,
    bankDetails: { bankName: f.bankName, accountName: f.accountName, accountType: f.accountType, accountNumber: f.accountNumber, ifsc: f.ifsc, branch: f.branch, upiId: f.upiId, bankAddress: f.bankAddress, qrCode: f.qrCode }
  };
  window.__tlInvEdit = tab === 'template' ? {
    values: { clientName: f.clientName, dueDate: f.dueDate }, items: f.items,
    setValue: (k, v) => set({ [k]: v }), setItem, removeItem
  } : null;
  useEffect(() => () => { window.__tlInvEdit = null; }, []);

  // ---- tiny field helpers ----
  const fld = (label, node, cls, required, errKey) => {
    const msg = errKey ? errs[errKey] : '';
    return jsxs('label', {
      className: 'field' + (msg ? ' is-bad' : '') + (cls ? ' ' + cls : ''),
      'data-err-key': errKey || undefined,
      children: [jsx('span', { children: required ? label + ' *' : label }), node, msg ? jsx('small', { className: 'field__err', children: msg }) : null]
    });
  };
  const inp = (key, ph, extra) => jsx('input', Object.assign({ className: 'input' + (errs[key] ? ' is-bad' : ''), 'aria-invalid': errs[key] ? 'true' : undefined, value: f[key], placeholder: ph || '', onChange: (e) => set({ [key]: e.target.value }) }, extra || {}));
  const sel = (key, opts, onChange) => jsx('select', { className: 'select' + (errs[key] ? ' is-bad' : ''), 'aria-invalid': errs[key] ? 'true' : undefined, value: f[key], onChange: onChange || ((e) => set({ [key]: e.target.value })), children: [jsx('option', { value: '', children: 'Select…' }, '__none'), ...opts.map(([v, l]) => jsx('option', { value: v, children: l }, v))] });
  const card = (title, sub, icon, right, children, ck) => jsxs('section', { className: ck ? 'ivb-sub is-collapsible' + (openSec[ck] ? ' is-open' : '') : 'ivb-card', children: [
    jsxs('div', { className: 'ivb-card__head', onClick: ck ? (e) => { if (!e.target.closest('select,label,.ivb-pick,button')) toggleSec(ck); } : undefined, children: [
      jsx('span', { className: 'ivb-card__ico', children: jsx(Icon, { name: icon }) }),
      jsxs('div', { className: 'ivb-card__txt', children: [jsx('b', { children: title }), sub ? jsx('small', { children: sub }) : null] }),
      right || null,
      ck ? jsx('button', { type: 'button', className: 'ivb-chev', 'aria-expanded': !!openSec[ck], title: openSec[ck] ? 'Collapse' : 'Expand', onClick: () => toggleSec(ck), 'aria-label': openSec[ck] ? 'Collapse section' : 'Expand section', children: jsx('svg', { className: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', children: jsx('polyline', { points: '6 9 12 15 18 9' }) }) }) : null
    ] }),
    (!ck || openSec[ck]) ? jsx('div', { className: 'ivb-card__body', children }) : null
  ] });
  const opt = (on, title, desc, tag, tagTone, onClick) => jsxs('button', { type: 'button', className: 'ivb-opt' + (on ? ' is-on' : ''), onClick, children: [
    jsxs('span', { className: 'ivb-opt__top', children: [jsx('b', { children: title }), jsx('i', { className: 'ivb-opt__radio' })] }),
    desc ? jsx('small', { children: desc }) : null,
    tag ? jsx('em', { className: 'ivb-opt__tag ivb-opt__tag--' + (tagTone || 'good'), children: tag }) : null
  ] });
  const hsnList = [...new Set([f.hsn, ...slabs.map((s) => s.hsnCode)].filter(Boolean))];

  const formTab = jsxs('div', { className: 'ivb-stack', children: [
    jsxs('div', { className: 'ivb-row2', children: [
    card('Client selection', 'Choose a registered CRM client or type the details manually.', 'deals', null, jsxs('div', { className: 'ivb-stack ivb-stack--tight', children: [
      jsxs('div', { className: 'ivb-opts ivb-opts--2', children: [
        opt(f.clientMode === 'registered', 'Select Registered Client', 'Pick from existing CRM clients with auto-filled tax status & linked projects', null, null, () => set({ clientMode: 'registered' })),
        opt(f.clientMode === 'manual', 'Enter Client Details Manually', 'Type client name, email, phone, GSTIN and billing address directly', null, null, () => set({ clientMode: 'manual', clientId: '' }))
      ] }),
      f.clientMode === 'registered'
        ? jsxs(Fragment, { children: [
            jsxs('div', { className: 'ivb-grid ivb-grid--2', children: [
              fld('Billed client', jsx('select', { className: 'select' + (errs.clientId ? ' is-bad' : ''), 'aria-invalid': errs.clientId ? 'true' : undefined, value: f.clientId, onChange: (e) => pickClient(e.target.value), children: [jsx('option', { value: '', key: '__', children: 'Select billed client...' }), ...clients.map((c) => jsx('option', { value: c.clientId || c._id, key: c._id, children: c.company || c.name }))] }), '', true, 'clientId'),
              fld('Associated client project', jsx('select', {
                className: 'select',
                'data-project-id': f.projectId || '',
                value: f.projectId || (f.projectName ? '__legacy:' + f.projectName : ''),
                onChange: (e) => {
                  const v = e.target.value;
                  if (!v) { set({ projectId: '', projectName: '' }); return; }
                  if (v.startsWith('__legacy:')) { set({ projectId: '', projectName: v.slice(9) }); return; }
                  const prj = (clientProjects || []).find((p) => String(p.id) === String(v));
                  set({ projectId: v, projectName: prj ? prj.title : '' });
                },
                children: [
                  jsx('option', { value: '', key: '__', children: 'General retainer / direct account invoice' }),
                  ...(f.projectName && !f.projectId && !(clientProjects || []).some((p) => p.title === f.projectName)
                    ? [jsx('option', { value: '__legacy:' + f.projectName, key: '__cur_proj', children: f.projectName })]
                    : []),
                  ...(clientProjects || []).map((p) => jsx('option', { value: p.id || p.title, key: p.id || p.title, children: p.title }))
                ]
              }))
            ] }),
            jsx('div', { className: 'ivb-hint', children: selectedClient
              ? `${selectedClient.company || selectedClient.name}${f.gstOption !== 'NOGST' ? ` · GSTIN ${selectedClient.gstNumber || 'not on file'}` : ''} · ${selectedClient.email || 'no email'} · ${selectedClient.phone || 'no phone'}`
              : 'Select a client from the dropdown above to view contact details, tax status and linked records.' })
          ] })
        : jsxs('div', { className: 'ivb-grid ivb-grid--3', children: [
            fld('Client / buyer name', inp('clientName', 'e.g. Acme Corporation'), 'ivb-span-2', true, 'clientName'),
            fld('Email', inp('clientEmail', 'billing@client.com', { type: 'email' }), '', false, 'clientEmail'),
            fld('Phone', inp('clientPhone', '+91 98765 43210')),
            f.gstOption !== 'NOGST' ? fld('Buyer GSTIN' + (f.gstOption === 'B2B' ? '' : ' (optional)'), inp('buyerGstin', '15-character GSTIN, e.g. 27AAAAA0000A1Z5'), '', f.gstOption === 'B2B', 'buyerGstin') : null,
            f.gstOption !== 'NOGST' ? fld('Buyer PAN (optional)', inp('buyerPan', '10-character PAN'), '', false, 'buyerPan') : null,
            fld('Billing address', inp('buyerAddress', 'Full billing address'), f.gstOption === 'NOGST' ? 'ivb-span-2' : 'ivb-span-3')
          ] })
    ] })),
    // 2. invoice details (includes GST invoicing option + conditional Tax regime / type)
    card('Invoice details', null, 'receipt', jsx('span', { className: 'ivb-badge', children: !f.gstOption ? 'Select GST option' : (f.gstOption === 'NOGST' ? 'Bill of supply · 0% tax' : `${f.gstOption} tax invoice${f.gstOption === 'B2B' ? ' (ITC eligible)' : ''}`) }), jsxs('div', { className: 'ivb-grid ivb-grid--2', children: [
      fld('Invoice number', jsxs('div', {
        className: 'ivb-auto',
        children: [
          jsx('input', {
            className: 'input' + (errs.invoiceNumber ? ' is-bad' : ''),
            'aria-invalid': errs.invoiceNumber ? 'true' : undefined,
            'aria-label': 'Invoice number',
            value: f.invoiceNumber,
            placeholder: nextNo || 'e.g. INV-2026-0001',
            onChange: (e) => set({ invoiceNumber: e.target.value })
          }),
          jsx('button', {
            type: 'button',
            className: 'ivb-auto__btn',
            title: 'Fill next auto-generated invoice number',
            onClick: fillAutoInvoiceNumber,
            children: 'Auto'
          })
        ]
      }), '', true, 'invoiceNumber'),
      jsx('div', { 'data-err-key': 'crmBranch', children: jsx(BranchSelectField, { value: f.crmBranch, autoDefault: !editing, err: errs.crmBranch, onChange: (e) => set({ crmBranch: e.target.value }) }) }),
      fld('Invoice issue date', inp('issueDate', '', { type: 'date' }), '', true, 'issueDate'),
      fld('Payment due date', inp('dueDate', '', { type: 'date' }), '', true, 'dueDate'),
      fld('GST invoicing option', sel('gstOption', [['B2B', 'B2B (Business to Business)'], ['B2C', 'B2C (Business to Consumer)'], ['NOGST', 'Without GST']]), '', true, 'gstOption'),
      (f.gstOption === 'B2B' || f.gstOption === 'B2C')
        ? fld('Tax regime / type', sel('regime', [['INTRA', 'Intra-State (CGST + SGST)'], ['INTER', 'Inter-State (IGST - 100% Integrated Tax)']]), '', true, 'regime')
        : null,
      (f.gstOption === 'B2B' || f.gstOption === 'B2C') && slabs.length
        ? fld('GST tax slab (HSN / rate)', jsx('select', {
            className: 'select',
            'aria-label': 'GST tax slab',
            'data-gst-rate-id': f.gstTaxRateId || '',
            value: f.gstTaxRateId || '',
            onChange: (e) => {
              const sid = e.target.value;
              const slab = slabs.find((s) => String(s._id) === String(sid));
              if (!slab) { set({ gstTaxRateId: '' }); return; }
              const nextHsn = slab.hsnCode || f.hsn;
              set({
                gstTaxRateId: String(slab._id),
                gstRate: Number(slab.gstRate) || 0,
                hsn: nextHsn,
                items: f.items.map((it) => (!it.hsn || it.hsn === f.hsn) ? { ...it, hsn: nextHsn } : it)
              });
            },
            children: [
              jsx('option', { value: '', key: '__none', children: 'Default GST slab...' }),
              ...slabs
                .filter((s) => s.status !== 'Inactive' || String(s._id) === String(f.gstTaxRateId))
                .map((s) => jsx('option', {
                  value: String(s._id),
                  key: s._id,
                  children: `${s.serviceName ? s.serviceName + ' · ' : ''}${s.hsnCode ? 'HSN ' + s.hsnCode + ' · ' : ''}${s.gstRate}%${s.isDefault ? ' (Default)' : ''}`
                }))
            ]
          }))
        : null
    ] })),
    ] }),
    // 4. line items
    card('Line items & pricing (tabular entry)', null, 'receipt', jsx('button', { type: 'button', className: 'btn btn--sm', onClick: addItem, children: [jsx(Icon, { name: 'plus' }), ' Add row'] }), [jsx('div', { className: 'ivb-table-wrap', children: jsxs('table', { className: 'ivb-table', children: [
      jsx('thead', { children: jsxs('tr', { children: ['S NO', 'Description *', 'Price (₹) *', 'Qty', ...(noGst ? [] : ['HSN', 'GST %', ...(f.regime === 'INTRA' ? ['CGST (₹)', 'SGST (₹)'] : ['IGST (₹)'])]), 'Total', ''].map((h, i) => jsx('th', { children: h }, i)) }) }),
      jsx('tbody', { children: f.items.map((it, i) => jsxs('tr', { children: [
        jsx('td', { children: jsx('span', { className: 'sno-pill ' + (i < 3 ? 'sno-pill--top' : 'sno-pill--normal'), children: i + 1 }) }),
        jsx('td', { children: jsx('textarea', { className: 'textarea ivb-desc' + (errs[`item_${i}_description`] ? ' is-bad' : ''), 'data-err-key': `item_${i}_description`, 'aria-invalid': errs[`item_${i}_description`] ? 'true' : undefined, rows: 2, value: it.description, placeholder: 'e.g. System design & architecture', onChange: (e) => setItem(i, 'description', e.target.value) }) }),
        jsx('td', { children: jsx('input', { className: 'input ivb-num' + (errs[`item_${i}_price`] ? ' is-bad' : ''), 'data-err-key': `item_${i}_price`, 'aria-invalid': errs[`item_${i}_price`] ? 'true' : undefined, type: 'number', min: 0, step: 'any', value: it.price, placeholder: '0.00', onChange: (e) => setItem(i, 'price', e.target.value) }) }),
        jsx('td', { children: jsx('input', { className: 'input ivb-num ivb-qty' + (errs[`item_${i}_qty`] ? ' is-bad' : ''), 'data-err-key': `item_${i}_qty`, 'aria-invalid': errs[`item_${i}_qty`] ? 'true' : undefined, type: 'number', min: 0, step: 'any', value: it.qty, onChange: (e) => setItem(i, 'qty', e.target.value) }) }),
        ...(noGst ? [] : [
          jsx('td', { children: jsx('input', { className: 'input ivb-hsn', list: 'ivb-hsn-list', value: it.hsn, onChange: (e) => setItem(i, 'hsn', e.target.value) }) }),
          jsx('td', { className: 'ivb-pct', children: (noGst ? 0 : gstRate) + '%' }),
          ...(noGst || f.regime !== 'INTRA' ? [jsx('td', { className: 'ivb-taxamt', children: '₹' + fmt2(lineTotal(it) * taxRatio * gstRate / 100) }, 'a')] : [jsx('td', { className: 'ivb-taxamt', children: '₹' + fmt2(lineTotal(it) * taxRatio * gstRate / 200) }, 'c'), jsx('td', { className: 'ivb-taxamt', children: '₹' + fmt2(lineTotal(it) * taxRatio * gstRate / 200) }, 's')])
        ]),
        jsx('td', { className: 'ivb-amt', children: '₹' + lineTotal(it).toLocaleString('en-IN') }),
        jsx('td', { children: jsx('button', { type: 'button', className: 'ivb-del', disabled: f.items.length < 2, title: 'Remove row', 'aria-label': 'Remove row', onClick: () => removeItem(i), children: '×' }) })
      ] }, i)) })
    ] }) }),
    errs.items ? jsx('div', { className: 'ivb-err-banner', role: 'alert', children: errs.items }) : null,
    jsxs('div', { className: 'ivb-totals', children: [
      jsxs('div', { children: [jsx('span', { children: `Subtotal (${f.items.length} item${f.items.length === 1 ? '' : 's'})` }), jsx('b', { children: '₹' + subtotal.toLocaleString('en-IN') })] }),
      jsxs('div', { className: 'ivb-disc', children: [
        jsx('span', { children: 'Discount' }),
        jsxs('div', { className: 'ivb-disc__ctl', 'data-err-key': 'discountValue', children: [
          jsx('select', { className: 'select', 'aria-label': 'Discount type', value: f.discountType, onChange: (e) => set({ discountType: e.target.value, discountValue: (e.target.value === 'percent' || e.target.value === 'flat') ? f.discountValue : '' }), children: [['', 'Select…'], ['none', 'None'], ['percent', 'Percent (%)'], ['flat', 'Flat (₹)']].map(([v, l]) => jsx('option', { value: v, children: l }, v || '__none')) }),
          (f.discountType === 'percent' || f.discountType === 'flat') ? jsx('input', { className: 'input ivb-num' + (errs.discountValue ? ' is-bad' : ''), 'aria-invalid': errs.discountValue ? 'true' : undefined, type: 'number', min: 0, max: f.discountType === 'percent' ? 100 : undefined, step: 'any', placeholder: f.discountType === 'percent' ? '0 %' : '0.00', 'aria-label': 'Discount value', value: f.discountValue, onChange: (e) => set({ discountValue: e.target.value }) }) : null,
          errs.discountValue ? jsx('small', { className: 'field__err', children: errs.discountValue }) : null
        ] })
      ] }),
      discountAmount > 0 ? jsxs('div', { className: 'ivb-totals__disc', children: [jsx('span', { children: f.discountType === 'percent' ? `Discount (${dVal}%)` : 'Discount' }), jsx('b', { children: '− ₹' + fmt2(discountAmount) })] }) : null,
      noGst ? null : jsxs('div', { children: [jsx('span', { children: f.regime === 'INTRA' ? `CGST + SGST (${gstRate}%)` : `Integrated GST - IGST (${gstRate}%)` }), jsx('b', { children: '+ ₹' + gstAmount.toLocaleString('en-IN') })] }),
      jsxs('div', { className: 'ivb-totals__grand', children: [jsx('span', { children: 'Invoice total amount' }), jsx('b', { children: '₹' + fmt2(totalAmount) })] }),
      jsxs('div', { className: 'ivb-adv', children: [
        jsx('span', { children: 'Advance' }),
        jsxs('div', { className: 'ivb-adv__ctl', 'data-err-key': 'advanceAmount', children: [
          jsx('input', { className: 'input ivb-adv__date' + (errs.advanceDate ? ' is-bad' : ''), type: 'date', 'aria-label': 'Advance date', title: 'Advance received date', value: f.advanceDate, onChange: (e) => set({ advanceDate: e.target.value }) }),
          jsx('input', { className: 'input ivb-num ivb-adv__amt' + (errs.advanceAmount ? ' is-bad' : ''), type: 'number', min: 0, step: 'any', placeholder: '0.00', 'aria-label': 'Advance amount', title: 'Advance amount (₹)', value: f.advanceAmount, onChange: (e) => set({ advanceAmount: e.target.value }) }),
          (errs.advanceAmount || errs.advanceDate) ? jsx('small', { className: 'field__err', children: errs.advanceAmount || errs.advanceDate }) : null
        ] })
      ] }),
      advAmount > 0 ? jsxs('div', { className: 'ivb-totals__disc', children: [jsx('span', { children: 'Advance paid' + (f.advanceDate ? ` (${f.advanceDate})` : '') }), jsx('b', { children: '− ₹' + fmt2(advAmount) })] }) : null,
      otherPaid > 0 ? jsxs('div', { className: 'ivb-totals__disc', children: [jsx('span', { children: 'Other payments recorded' }), jsx('b', { children: '− ₹' + fmt2(otherPaid) })] }) : null,
      (advAmount > 0 || otherPaid > 0) ? jsxs('div', { className: 'ivb-totals__bal', children: [jsx('span', { children: 'Balance due' }), jsx('b', { children: '₹' + fmt2(balanceDue) })] }) : null
    ] })]),
    jsx('datalist', { id: 'ivb-hsn-list', children: hsnList.map((h) => jsx('option', { value: h }, h)) }),
    // 6-8. company, bank and signatory live in ONE container
    jsxs('section', { className: 'ivb-card ivb-card--group', children: [
    card('Company details, branding & authorised signatory', (f.companyName || 'No company set') + (f.companyGst && f.gstOption !== 'NOGST' ? ' · GSTIN ' + f.companyGst : '') + (f.companyEmail ? ' · ' + f.companyEmail : ''), 'finance',
      jsxs('label', { className: 'ivb-pick', children: [jsx('select', { className: 'select', 'aria-label': 'Sender profile', value: senderSel, onChange: (e) => pickSender(e.target.value), children: [jsx('option', { value: '', key: '__', disabled: true, children: 'Select sender profile...' }), jsx('option', { value: '__manual', key: '__m', children: 'Enter manually' }), ...senders.map((s) => jsx('option', { value: s._id, key: s._id, children: (s.label || (s.data || {}).companyName || 'Profile') + (s.isDefault ? ' (default)' : '') }))] })] }),
      [jsx('fieldset', { className: 'ivb-fs' + (lockS ? ' is-view' : ''), disabled: lockS, children: [jsxs('div', { className: 'ivb-grid ivb-grid--3', children: [
        fld('Company / issuer name', inp('companyName', 'e.g. Aedentek Cloud Solutions LLP'), '', true, 'companyName'),
        fld('Company tagline / subtitle', inp('companyTagline', 'e.g. Smart Cloud & Digital Solutions')),
        fld('Contact person / designation', inp('companyContactPerson', 'e.g. Accounts Department')),
        fld('Company email', inp('companyEmail', 'admin@company.com', { type: 'email' }), '', false, 'companyEmail'),
        fld('Company phone', inp('companyPhone', '+91 80562 05305')),
        f.gstOption !== 'NOGST' ? fld('Company GSTIN', inp('companyGst', 'e.g. 33AAAAA0000A1Z5'), '', false, 'companyGst') : null,
        f.gstOption !== 'NOGST' ? fld('Company PAN', inp('companyPan', 'e.g. AABCA9988C'), '', false, 'companyPan') : null,
        fld('Corporate / registered address', inp('companyAddress', 'e.g. #1, Thomas Street, Narimedu, Madurai - 625002'), f.gstOption === 'NOGST' ? 'ivb-span-1' : 'ivb-span-2'),
        fld('Company brand logo (URL or upload)', inp('companyLogo', 'https://... or upload'), 'ivb-span-3')
      ] }),
      jsxs('div', { className: 'ivb-subhead', children: [jsx('b', { children: 'Authorised signatory & official seal' }), jsx('small', { children: (f.signatoryName || 'No signatory set') + (f.signatoryDesignation ? ' · ' + f.signatoryDesignation : '') })] }),
      jsxs('div', { className: 'ivb-grid ivb-grid--2', children: [
      fld('Signatory name', inp('signatoryName', 'e.g. Rahul Sen')),
      fld('Designation / capacity', jsxs('div', { className: 'ivb-chipbox', children: [inp('signatoryDesignation', 'Authorised Signatory'), jsx('div', { className: 'ivb-chips', children: IB_DESIGNATIONS.map((d) => jsx('button', { type: 'button', className: 'ivb-chip' + (f.signatoryDesignation === d ? ' is-on' : ''), onClick: () => set({ signatoryDesignation: d }), children: d }, d)) })] })),
      fld('Official seal / stamp & signature image (URL or upload)', inp('signatorySeal', 'https://... or upload'), 'ivb-span-2')
    ] })] })], 'company'),
    // 7. bank
    card('Bank & wire remittance details', (f.bankName || 'No bank set') + (f.accountNumber ? ' · A/c ••••' + String(f.accountNumber).slice(-4) : '') + (f.ifsc ? ' · ' + f.ifsc : ''), 'finance',
      jsxs('label', { className: 'ivb-pick', children: [jsx('select', { className: 'select', 'aria-label': 'Bank account', value: bankSel, onChange: (e) => pickBank(e.target.value), children: [jsx('option', { value: '', key: '__', disabled: true, children: 'Select bank account...' }), jsx('option', { value: '__manual', key: '__m', children: 'Enter manually' }), ...banks.map((b) => jsx('option', { value: b._id, key: b._id, children: (b.label || (b.data || {}).bankName || 'Account') + (b.isDefault ? ' (default)' : '') }))] })] }),
      jsx('fieldset', { className: 'ivb-fs' + (lockB ? ' is-view' : ''), disabled: lockB, children: jsxs('div', { className: 'ivb-grid ivb-grid--4', children: [
        fld('Bank name', inp('bankName', 'e.g. HDFC Bank')),
        fld('Account name / beneficiary', inp('accountName', 'e.g. Aedentek Technologies Pvt Ltd')),
        fld('Account type', sel('accountType', [['Current', 'Current'], ['Savings', 'Savings']])),
        fld('Account number', inp('accountNumber', 'e.g. 50200083921840')),
        fld('IFSC / RTGS code', inp('ifsc', 'e.g. HDFC0000240')),
        fld('Branch name', inp('branch', 'e.g. BKC Branch, Mumbai')),
        fld('UPI ID / VPA', inp('upiId', 'e.g. aedentek@hdfcbank'), 'ivb-span-2'),
        fld('Branch physical address', inp('bankAddress', 'e.g. Ground Floor, Trade Centre, Bandra Kurla Complex, Mumbai - 400051'), 'ivb-span-4'),
        fld('Payment QR code (URL or upload)', inp('qrCode', 'https://... or upload'), 'ivb-span-4')
      ] }) }), 'bank')
    ] })
  ] });

  return jsxs('div', { className: 'inv-editor ivb', children: [
    jsxs('div', { className: 'inv-editor__bar', children: [
      jsxs('button', { type: 'button', className: 'btn btn--ghost', onClick: () => onClose(false), children: [jsx(Icon, { name: 'arrow-left' }), 'Back to invoices'] }),
      jsxs('div', { className: 'inv-editor__title', children: [jsx('b', { children: editing ? `Editing ${f.invoiceNumber || invoice.invoiceNumber || 'invoice'}` : `New invoice ${f.invoiceNumber || nextNo || ''}` }), jsx('small', { children: editing ? 'Totals and balance are recalculated from the line items.' : 'Fill the bill below; the Template tab shows it on your default template.' })] }),
      jsxs('div', { className: 'inv-editor__actions', children: [
        jsx('button', { type: 'button', className: 'btn', onClick: () => onClose(false), children: 'Cancel' }),
        jsx('button', { type: 'button', className: 'btn btn--primary', disabled: saving, onClick: save, children: saving ? 'Saving...' : (editing ? 'Save changes' : 'Create invoice') })
      ] })
    ] }),
    jsxs('div', { className: 'tabs ivb-tabs', role: 'tablist', children: [
      jsx('button', { type: 'button', role: 'tab', className: 'tab' + (tab === 'form' ? ' is-active' : ''), onClick: () => setTab('form'), children: [jsx(Icon, { name: 'receipt' }), 'Bill form'] }),
      jsx('button', { type: 'button', role: 'tab', className: 'tab' + (tab === 'template' ? ' is-active' : ''), onClick: () => setTab('template'), children: [jsx(Icon, { name: 'eye' }), 'Template (live preview)'] })
    ] }),
    tab === 'form' ? formTab : jsx('div', { className: 'inv-editor__canvas', children: jsx('div', { className: 'inv-editor__sheet', children: jsx(InvoiceDocView, { invoice: draft }) }) })
  ] });
}

// Full-page invoice editor: the DEFAULT template itself is the form - type straight onto it.
function InvoicePageLayout({ modalProps, draft, onBack, tb }) {
  useEffect(() => () => { window.__tlInvEdit = null; }, []);
  let tplName = 'Classic Corporate';
  try {
    const saved = JSON.parse(localStorage.getItem('tessly:templateDefault') || 'null');
    const meta = saved && TEMPLATE_META.find((x) => x.id === saved.selected);
    if (meta) tplName = meta.name || meta.label || meta.id;
  } catch (e) {}
  const field = (label, node, cls) => jsxs('label', { className: 'inv-tb__f' + (cls ? ' ' + cls : ''), children: [jsx('span', { children: label }), node] });
  return jsxs('div', {
    className: 'inv-editor',
    children: [
      jsxs('div', {
        className: 'inv-editor__bar',
        children: [
          jsxs('button', { type: 'button', className: 'btn btn--ghost', onClick: onBack, children: [jsx(Icon, { name: 'arrow-left' }), 'Back to invoices'] }),
          jsxs('div', { className: 'inv-editor__title', children: [jsx('h2', { children: modalProps.title }), jsx('small', { children: `Click any highlighted value on the ${tplName} template to edit it.` })] }),
          jsx('div', { className: 'inv-editor__actions', children: modalProps.foot })
        ]
      }),
      jsxs('div', {
        className: 'inv-tb',
        children: [
          field('Invoice title *', jsx('input', { className: 'input', value: tb.title, placeholder: 'e.g. Core System Engineering', onChange: (e) => tb.setTitle(e.target.value) }), 'inv-tb__f--wide'),
          field('GST classification', jsxs('select', { className: 'select', value: tb.gstCategory, onChange: (e) => tb.onCategory(e.target.value), children: [
            jsx('option', { value: '', children: 'Select…' }),
            jsx('option', { value: 'B2B', children: 'B2B (Registered Supply)' }),
            jsx('option', { value: 'B2C', children: 'B2C (Consumer Retail)' }),
            jsx('option', { value: 'Export LUT', children: 'Export LUT (0%)' })
          ] })),
          field('GST regime', jsxs('select', { className: 'select', value: tb.gstType, disabled: tb.gstCategory === 'Export LUT', onChange: (e) => tb.setGstType(e.target.value), children: [
            jsx('option', { value: '', children: 'Select…' }),
            jsx('option', { value: 'CGST+SGST', children: 'CGST + SGST (Intra-State)' }),
            jsx('option', { value: 'IGST', children: 'IGST (Inter-State)' }),
            jsx('option', { value: 'Export LUT', children: 'Export LUT (0%)' })
          ] })),
          field('Buyer GSTIN', jsx('input', { className: 'input', value: tb.buyerGstin, placeholder: 'e.g. 27AAAAA0000A1Z5', onChange: (e) => tb.setBuyerGstin(e.target.value) })),
          field('Due date', jsx('input', { className: 'input', type: 'date', value: tb.dueDate, onChange: (e) => tb.setDueDate(e.target.value) })),
          jsx('button', { type: 'button', className: 'btn btn--primary inv-tb__add', onClick: tb.addItem, children: [jsx(Icon, { name: 'plus' }), 'Add line item'] })
        ]
      }),
      jsx('div', { className: 'inv-editor__canvas', children: jsx('div', { className: 'inv-editor__sheet', children: jsx(InvoiceDocView, { invoice: draft }) }) })
    ]
  });
}

function CreateInvoiceModal({ onClose, onSuccess, invoice, page }) {
  const editing = Boolean(invoice);
  const { activeBranch, defaultBranch } = useBranch();
  const [branch, setBranch] = useState(() => (invoice && invoice.branch) || '');
  const [clientName, setClientName] = useState(invoice ? invoice.clientName || '' : '');
  const [title, setTitle] = useState(invoice ? invoice.title || '' : '');
  const [gstCategory, setGstCategory] = useState(invoice ? invoice.gstCategory || '' : '');
  const [gstType, setGstType] = useState(invoice ? invoice.gstType || '' : '');
  const [buyerGstin, setBuyerGstin] = useState(invoice ? invoice.buyerGstin || '' : '');
  const [hsn, setHsn] = useState(invoice ? invoice.hsn || '' : '');
  const [dueDate, setDueDate] = useState(() => (invoice && invoice.dueDate ? invoice.dueDate : ''));
  const [items, setItems] = useState(() =>
    invoice && Array.isArray(invoice.items) && invoice.items.length
      ? invoice.items.map((it) => ({ description: it.description || '', hsn: it.hsn || '', price: it.price, qty: it.qty }))
      : [{ description: '', hsn: '', price: '', qty: '' }]
  );
  const [submitting, setSubmitting] = useState(false);
  const [errs, setErrs] = useState({});
  const clrErr = (k) => setErrs((p) => (p && p[k] ? { ...p, [k]: '' } : p));

  const subtotal = items.reduce((acc, it) => acc + ((Number(it.price) || 0) * (Number(it.qty) || 0)), 0);
  // New invoices start from the DEFAULT GST slab (Settings > GST & HSN Slabs): its HSN/SAC and rate.
  const [defaultRate, setDefaultRate] = useState(null);
  useEffect(() => {
    if (editing) return undefined;
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/settings'); const j = await r.json();
        const g = j && j.data && j.data.gstSettings;
        if (alive && g) {
          if (g.defaultHsn) { setHsn(g.defaultHsn); setItems((prev) => prev.map((it) => (it.description || it.price ? it : { ...it, hsn: g.defaultHsn }))); }
          if (Number(g.defaultGstRate) > 0) setDefaultRate(Number(g.defaultGstRate));
        }
      } catch (e) {}
    })();
    return () => { alive = false; };
  }, []);

  useLiveSync(() => {
    if (editing) return;
    fetch('/api/settings').then((r) => r.json()).then((j) => {
      const g = j && j.data && j.data.gstSettings;
      if (g && Number(g.defaultGstRate) > 0) setDefaultRate(Number(g.defaultGstRate));
    }).catch(() => {});
  }, ['settings', 'gst-rates']);
  const gstRate = gstCategory === 'Export LUT' ? 0 : (editing ? (Number(invoice.gstRate) > 0 ? Number(invoice.gstRate) : 0) : (defaultRate || 0));
  const gstAmount = Math.round((subtotal * gstRate) / 100);
  const totalAmount = subtotal + gstAmount;

  const handleCategoryChange = (val) => {
    setGstCategory(val);
    clrErr('gstCategory');
    if (val === 'Export LUT') {
      setGstType('Export LUT');
      clrErr('gstType');
    } else if (val === 'B2B') {
      setGstType('CGST+SGST');
      clrErr('gstType');
    } else {
      setGstType('IGST');
      clrErr('gstType');
    }
  };

  const handleItemChange = (index, field, value) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
    clrErr('items');
    clrErr(`item_${index}_${field}`);
  };

  const addItem = () => {
    setItems(prev => [...prev, { description: '', hsn: hsn || '', price: '', qty: 1 }]);
  };

  const removeItem = (index) => {
    if (items.length > 1) {
      setItems(prev => prev.filter((_, i) => i !== index));
    }
  };

  const handleSubmit = async () => {
    const nextErrs = {};
    if (!clientName.trim()) nextErrs.clientName = 'Please enter the client / buyer name';
    const brErr = window.TesslyBranch ? window.TesslyBranch.validate(branch, { allowAll: false }) : (String(branch || '').trim() ? '' : 'Branch is required');
    if (brErr) nextErrs.branch = brErr;
    if (!title.trim()) nextErrs.title = 'Please enter the invoice title';
    if (!gstCategory) nextErrs.gstCategory = 'Please select GST classification';
    if (gstCategory !== 'Export LUT' && !gstType) nextErrs.gstType = 'Please select GST regime';
    if (!dueDate) nextErrs.dueDate = 'Please select due date';
    const validItems = items.filter(it => it.description.trim() || Number(it.price) > 0);
    if (validItems.length === 0) {
      nextErrs.items = 'Please add at least one line item with description and price';
      nextErrs.item_0_description = 'Required';
    }
    if (Object.keys(nextErrs).length) {
      setErrs(nextErrs);
      focusFirstFieldError(nextErrs, '.modal, .drawer');
      return;
    }
    setErrs({});

    setSubmitting(true);
    const formattedItems = validItems.map((it, idx) => ({
      sNo: idx + 1,
      description: it.description.trim(),
      hsn: it.hsn || hsn,
      price: Number(it.price) || 0,
      qty: Number(it.qty) || 1,
      total: (Number(it.price) || 0) * (Number(it.qty) || 1)
    }));

    try {
      const res = await fetch(editing ? `/api/invoices/${invoice._id}` : '/api/invoices', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? {
          clientName: clientName.trim(),
          branch: branch.trim(),
          title: title.trim(),
          hsn,
          gstCategory,
          gstType,
          buyerGstin: buyerGstin.trim(),
          dueDate,
          items: formattedItems
        } : {
          clientName: clientName.trim(),
          branch: branch.trim(),
          title: title.trim(),
          hsn,
          gstCategory,
          gstType,
          buyerGstin: buyerGstin.trim(),
          dueDate,
          subtotal,
          gstRate,
          gstAmount,
          totalAmount,
          paidAmount: 0,
          balance: totalAmount,
          status: 'Sent',
          items: formattedItems
        })
      });

      if (res.ok) {
        const json = await res.json();
        toast(editing ? `Tax Invoice ${json.data?.invoiceNumber || ''} updated` : `Tax Invoice ${json.data?.invoiceNumber || ''} created!`, { icon: 'check' });
        onClose();
        if (onSuccess) onSuccess();
      } else {
        const err = await res.json();
        toast(err.message || (editing ? 'Error updating invoice' : 'Error creating invoice'), { icon: 'alert' });
      }
    } catch (err) {
      toast('Error saving invoice: ' + err.message, { icon: 'alert' });
    } finally {
      setSubmitting(false);
    }
  };

  const modalProps = {
    title: editing ? `Edit Tax Invoice ${invoice.invoiceNumber || ''}` : 'Create Statutory Tax Invoice',
    sub: editing ? 'Totals and balance are recalculated from the line items.' : 'Issue statutory GST-compliant invoice',
    foot: jsxs(Fragment, {
      children: [
        jsx('button', { className: 'btn', type: 'button', onClick: onClose, children: 'Cancel' }),
        jsx('button', {
          className: 'btn btn--primary',
          type: 'button',
          disabled: submitting,
          onClick: handleSubmit,
          children: submitting ? (editing ? 'Saving...' : 'Creating...') : (editing ? 'Save Changes' : 'Create Invoice')
        })
      ]
    }),
    children: [
      jsxs('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '16px' },
        children: [
          jsxs('label', {
            className: 'field' + (errs.clientName ? ' is-bad' : ''),
            'data-err-key': 'clientName',
            children: [
              jsx('span', { children: 'Client / Buyer Name *' }),
              jsx('input', {
                className: 'input',
                'aria-invalid': errs.clientName ? 'true' : undefined,
                value: clientName,
                placeholder: 'e.g. Acme Corporation or Client Name',
                onChange: e => { setClientName(e.target.value); clrErr('clientName'); }
              }),
              errs.clientName ? jsx('small', { className: 'field__err', children: errs.clientName }) : null
            ]
          }),
          jsx('div', { 'data-err-key': 'branch', children: jsx(BranchSelectField, { value: branch, err: errs.branch, onChange: (e) => { setBranch(e.target.value); clrErr('branch'); } }) }),
          jsxs('label', {
            className: 'field' + (errs.title ? ' is-bad' : ''),
            'data-err-key': 'title',
            children: [
              jsx('span', { children: 'Invoice Title *' }),
              jsx('input', {
                className: 'input',
                'aria-invalid': errs.title ? 'true' : undefined,
                value: title,
                placeholder: 'e.g. Core System Engineering',
                onChange: e => { setTitle(e.target.value); clrErr('title'); }
              }),
              errs.title ? jsx('small', { className: 'field__err', children: errs.title }) : null
            ]
          }),
          jsxs('div', {
            className: 'fi-form-2col',
            style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' },
            children: [
              jsxs('label', {
                className: 'field' + (errs.gstCategory ? ' is-bad' : ''),
                'data-err-key': 'gstCategory',
                children: [
                  jsx('span', { children: 'GST Classification *' }),
                  jsxs('select', {
                    className: 'input',
                    'aria-invalid': errs.gstCategory ? 'true' : undefined,
                    value: gstCategory,
                    onChange: e => handleCategoryChange(e.target.value),
                    children: [
                      jsx('option', { value: '', children: 'Select classification…' }),
                      jsx('option', { value: 'B2B', children: 'B2B (Registered Supply)' }),
                      jsx('option', { value: 'B2C', children: 'B2C (Consumer Retail)' }),
                      jsx('option', { value: 'Export LUT', children: 'Export LUT (Zero-Rated 0%)' })
                    ]
                  }),
                  errs.gstCategory ? jsx('small', { className: 'field__err', children: errs.gstCategory }) : null
                ]
              }),
              jsxs('label', {
                className: 'field' + (errs.gstType ? ' is-bad' : ''),
                'data-err-key': 'gstType',
                children: [
                  jsx('span', { children: 'GST Regime / Tax Type *' }),
                  jsxs('select', {
                    className: 'input',
                    'aria-invalid': errs.gstType ? 'true' : undefined,
                    value: gstType,
                    disabled: gstCategory === 'Export LUT',
                    onChange: e => { setGstType(e.target.value); clrErr('gstType'); },
                    children: [
                      jsx('option', { value: '', children: 'Select tax type…' }),
                      jsx('option', { value: 'CGST+SGST', children: 'CGST (9%) + SGST (9%) — Intra-State' }),
                      jsx('option', { value: 'IGST', children: 'IGST (18%) — Inter-State' }),
                      jsx('option', { value: 'Export LUT', children: 'Export LUT (0% Zero-Rated)' })
                    ]
                  }),
                  errs.gstType ? jsx('small', { className: 'field__err', children: errs.gstType }) : null
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'fi-form-2col',
            style: { display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '14px' },
            children: [
              jsxs('label', {
                className: 'field',
                children: [
                  jsx('span', { children: 'Buyer GSTIN (for B2B ITC)' }),
                  jsx('input', {
                    className: 'input',
                    value: buyerGstin,
                    placeholder: 'e.g. 27AAAAA0000A1Z5',
                    onChange: e => setBuyerGstin(e.target.value)
                  })
                ]
              }),
              jsxs('label', {
                className: 'field' + (errs.dueDate ? ' is-bad' : ''),
                'data-err-key': 'dueDate',
                children: [
                  jsx('span', { children: 'Due Date *' }),
                  jsx('input', {
                    type: 'date',
                    className: 'input',
                    'aria-invalid': errs.dueDate ? 'true' : undefined,
                    value: dueDate,
                    onChange: e => { setDueDate(e.target.value); clrErr('dueDate'); }
                  }),
                  errs.dueDate ? jsx('small', { className: 'field__err', children: errs.dueDate }) : null
                ]
              })
            ]
          }),
          jsxs('div', {
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' },
                children: [
                  jsx('span', { style: { fontWeight: 600, fontSize: '13px' }, children: 'Itemized Deliverables / Services *' }),
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--ghost',
                    style: { padding: '3px 8px', fontSize: '12px' },
                    onClick: addItem,
                    children: '+ Add Item'
                  })
                ]
              }),
              items.map((item, idx) => (
                jsxs('div', {
                  key: idx,
                  style: {
                    background: 'var(--bg-subtle, rgba(255,255,255,0.03))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: '8px',
                    padding: '12px',
                    marginBottom: '10px'
                  },
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' },
                      children: [
                        jsx('span', { style: { fontSize: '12px', opacity: 0.7 }, children: `Line Item #${idx + 1}` }),
                        items.length > 1 && jsx('button', {
                          type: 'button',
                          style: { background: 'none', border: 'none', color: 'var(--red, #ef4444)', cursor: 'pointer', fontSize: '14px', padding: '0 4px' },
                          onClick: () => removeItem(idx),
                          title: 'Remove item',
                          children: '✕'
                        })
                      ]
                    }),
                    jsxs('label', {
                      className: 'field' + (errs[`item_${idx}_description`] ? ' is-bad' : ''),
                      'data-err-key': `item_${idx}_description`,
                      style: { marginBottom: '8px' },
                      children: [
                        jsx('span', { children: 'Item / Service Description' }),
                        jsx('input', {
                          className: 'input',
                          'aria-invalid': errs[`item_${idx}_description`] ? 'true' : undefined,
                          value: item.description,
                          placeholder: 'e.g. Core System Engineering',
                          onChange: e => handleItemChange(idx, 'description', e.target.value)
                        }),
                        errs[`item_${idx}_description`] ? jsx('small', { className: 'field__err', children: errs[`item_${idx}_description`] }) : null
                      ]
                    }),
                    jsxs('div', {
                      className: 'fi-item-grid',
                      style: { display: 'grid', gridTemplateColumns: '1.2fr 1.5fr 1fr 1.5fr', gap: '8px', alignItems: 'center' },
                      children: [
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { children: 'HSN/SAC' }),
                            jsx('input', {
                              className: 'input',
                              value: item.hsn,
                              placeholder: '998314',
                              onChange: e => handleItemChange(idx, 'hsn', e.target.value)
                            })
                          ]
                        }),
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { children: 'Price (₹)' }),
                            jsx('input', {
                              type: 'number',
                              className: 'input',
                              value: item.price,
                              placeholder: '0',
                              onChange: e => handleItemChange(idx, 'price', e.target.value)
                            })
                          ]
                        }),
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { children: 'Qty' }),
                            jsx('input', {
                              type: 'number',
                              className: 'input',
                              value: item.qty,
                              min: '1',
                              onChange: e => handleItemChange(idx, 'qty', e.target.value)
                            })
                          ]
                        }),
                        jsxs('div', {
                          style: { textAlign: 'right' },
                          children: [
                            jsx('span', { style: { display: 'block', fontSize: '11px', opacity: 0.6, marginBottom: '6px' }, children: 'Item Total' }),
                            jsx('span', {
                              style: { fontWeight: 600, fontSize: '13px', fontFamily: 'monospace' },
                              children: fmtINR((Number(item.price) || 0) * (Number(item.qty) || 0))
                            })
                          ]
                        })
                      ]
                    })
                  ]
                })
              ))
            ]
          }),
          jsxs('div', {
            style: {
              background: 'var(--card-bg, rgba(255,255,255,0.05))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
              borderRadius: '8px',
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            },
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px' },
                children: [
                  jsx('span', { style: { opacity: 0.8 }, children: 'Subtotal (Taxable Value):' }),
                  jsx('span', { style: { fontFamily: 'monospace', fontWeight: 600 }, children: fmtINR(subtotal) })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px' },
                children: [
                  jsx('span', { style: { opacity: 0.8 }, children: gstCategory === 'Export LUT' ? 'GST (Export LUT 0%):' : gstType === 'CGST+SGST' ? 'Statutory GST (CGST 9% + SGST 9% = 18%):' : 'Statutory GST (IGST 18%):' }),
                  jsx('span', { style: { fontFamily: 'monospace', fontWeight: 600 }, children: fmtINR(gstAmount) })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 700, paddingTop: '8px', borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.1))' },
                children: [
                  jsx('span', { children: 'Gross Invoice Total:' }),
                  jsx('span', { style: { color: 'var(--accent, #6366f1)', fontFamily: 'monospace' }, children: fmtINR(totalAmount) })
                ]
              })
            ]
          })
        ]
      })
    ]
  };

  if (page) {
    // Publish the editing API for the template (<Ed/> reads it while rendering)
    window.__tlInvEdit = {
      values: { clientName, dueDate },
      items,
      setValue: (f, v) => { if (f === 'clientName') setClientName(v); else if (f === 'dueDate') setDueDate(v); },
      setItem: handleItemChange,
      removeItem
    };
    const paidSoFar = invoice ? invoice.paidAmount || 0 : 0;
    const draft = {
      ...(invoice || {}),
      invoiceNumber: invoice ? invoice.invoiceNumber : 'INV-AUTO',
      clientName,
      title: title.trim(),
      gstCategory, gstType, buyerGstin, hsn, dueDate,
      issueDate: (invoice && invoice.issueDate) || new Date().toISOString().slice(0, 10),
      items: items.map((it, idx) => ({ sNo: idx + 1, description: it.description, hsn: it.hsn || hsn, price: Number(it.price) || 0, qty: Number(it.qty) || 0, total: (Number(it.price) || 0) * (Number(it.qty) || 0) })),
      subtotal, gstRate, gstAmount, totalAmount,
      paidAmount: paidSoFar,
      balance: Math.max(0, totalAmount - paidSoFar)
    };
    const tb = { title, setTitle, gstCategory, onCategory: handleCategoryChange, gstType, setGstType, buyerGstin, setBuyerGstin, dueDate, setDueDate, addItem };
    return jsx(InvoicePageLayout, { modalProps, draft, onBack: onClose, tb });
  }
  return jsxs(ModalDrawer, modalProps);
}

// ==========================================================================
// 7. CREATE COMMERCIAL PROPAGATION MODAL (CLEAN NON-STATIC SCHEMA)
// ==========================================================================
function CreatePropagationModal({ onClose, onSuccess, propagation }) {
  const editing = !!propagation;
  const { activeBranch, defaultBranch } = useBranch();
  const [branch, setBranch] = useState(() => (editing && propagation.branch) || '');
  const [clientName, setClientName] = useState(editing ? propagation.clientName || '' : '');
  const [title, setTitle] = useState(editing ? propagation.title || '' : '');
  const [validUntil, setValidUntil] = useState(() => (editing && propagation.validUntil ? String(propagation.validUntil).slice(0, 10) : ''));
  const [items, setItems] = useState(() =>
    editing && Array.isArray(propagation.items) && propagation.items.length
      ? propagation.items.map((it) => ({ description: it.description || '', rate: it.rate ?? '', qty: it.qty ?? it.quantity ?? '' }))
      : [{ description: '', rate: '', qty: '' }]
  );
  const [status, setStatus] = useState(editing ? propagation.status || '' : '');
  const [notes, setNotes] = useState(editing ? propagation.notes || '' : '');
  const [submitting, setSubmitting] = useState(false);
  const [pErrs, setPErrs] = useState({});
  const clrPErr = (k) => setPErrs((p) => (p && p[k] ? { ...p, [k]: '' } : p));

  const subtotal = items.reduce((acc, it) => acc + ((Number(it.rate) || 0) * (Number(it.qty) || 0)), 0);

  const handleItemChange = (index, field, value) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
    clrPErr('items');
    clrPErr(`item_${index}_${field}`);
  };

  const addItem = () => {
    setItems(prev => [...prev, { description: '', rate: '', qty: 1 }]);
  };

  const removeItem = (index) => {
    if (items.length > 1) {
      setItems(prev => prev.filter((_, i) => i !== index));
    }
  };

  const handleSubmit = async () => {
    const nextErrs = {};
    if (!clientName.trim()) nextErrs.clientName = 'Please enter the client entity name';
    const brErr = window.TesslyBranch ? window.TesslyBranch.validate(branch, { allowAll: false }) : (String(branch || '').trim() ? '' : 'Branch is required');
    if (brErr) nextErrs.branch = brErr;
    if (!title.trim()) nextErrs.title = 'Please enter scope / project title';
    if (!validUntil) nextErrs.validUntil = 'Please select validity date';
    const validItems = items.filter(it => it.description.trim() || Number(it.rate) > 0);
    if (validItems.length === 0) {
      nextErrs.items = 'Please add at least one deliverable item';
      nextErrs.item_0_description = 'Required';
    }
    if (Object.keys(nextErrs).length) {
      setPErrs(nextErrs);
      focusFirstFieldError(nextErrs, '.modal, .drawer');
      return;
    }
    setPErrs({});

    setSubmitting(true);
    const formattedItems = validItems.map(it => ({
      description: it.description.trim(),
      rate: Number(it.rate) || 0,
      qty: Number(it.qty) || 1,
      amount: (Number(it.rate) || 0) * (Number(it.qty) || 1)
    }));

    try {
      const res = await fetch(editing ? `/api/propagations/${propagation._id}` : '/api/propagations', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: clientName.trim(),
          branch: branch.trim(),
          title: title.trim(),
          validUntil,
          subtotal,
          total: subtotal,
          status: status || '',
          items: formattedItems,
          notes: notes.trim()
        })
      });

      if (res.ok) {
        const json = await res.json();
        toast(editing ? `Propagation ${json.data?.propagationNumber || ''} updated` : `Propagation ${json.data?.propagationNumber || ''} created!`, { icon: 'check' });
        onClose();
        if (onSuccess) onSuccess();
      } else {
        const err = await res.json();
        toast(err.message || 'Error creating propagation', { icon: 'alert' });
      }
    } catch (err) {
      toast('Error saving propagation: ' + err.message, { icon: 'alert' });
    } finally {
      setSubmitting(false);
    }
  };

  return jsxs(ModalDrawer, {
    title: editing ? `Edit ${propagation.propagationNumber}` : 'Create Propagation',
    sub: editing ? 'Update scope, deliverables, validity and status' : 'Draft formal scope & quotation commitment',
    foot: jsxs(Fragment, {
      children: [
        jsx('button', { className: 'btn', type: 'button', onClick: onClose, children: 'Cancel' }),
        jsx('button', {
          className: 'btn btn--primary',
          type: 'button',
          disabled: submitting,
          onClick: handleSubmit,
          children: submitting ? (editing ? 'Saving...' : 'Drafting...') : (editing ? 'Save Changes' : 'Draft Proposal')
        })
      ]
    }),
    children: [
      jsxs('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '16px' },
        children: [
          jsxs('label', {
            className: 'field' + (pErrs.clientName ? ' is-bad' : ''),
            'data-err-key': 'clientName',
            children: [
              jsx('span', { children: 'Client Entity *' }),
              jsx('input', {
                className: 'input',
                'aria-invalid': pErrs.clientName ? 'true' : undefined,
                value: clientName,
                placeholder: 'e.g. Acme Corporation or Client Name',
                onChange: e => { setClientName(e.target.value); clrPErr('clientName'); }
              }),
              pErrs.clientName ? jsx('small', { className: 'field__err', children: pErrs.clientName }) : null
            ]
          }),
          jsx('div', { 'data-err-key': 'branch', children: jsx(BranchSelectField, { value: branch, err: pErrs.branch, onChange: (e) => { setBranch(e.target.value); clrPErr('branch'); } }) }),
          jsxs('label', {
            className: 'field' + (pErrs.title ? ' is-bad' : ''),
            'data-err-key': 'title',
            children: [
              jsx('span', { children: 'Scope / Project Title *' }),
              jsx('input', {
                className: 'input',
                'aria-invalid': pErrs.title ? 'true' : undefined,
                value: title,
                placeholder: 'e.g. Mobile Application Extension Phase 2',
                onChange: e => { setTitle(e.target.value); clrPErr('title'); }
              }),
              pErrs.title ? jsx('small', { className: 'field__err', children: pErrs.title }) : null
            ]
          }),
          jsxs('label', {
            className: 'field' + (pErrs.validUntil ? ' is-bad' : ''),
            'data-err-key': 'validUntil',
            children: [
              jsx('span', { children: 'Validity Date *' }),
              jsx('input', {
                type: 'date',
                className: 'input',
                'aria-invalid': pErrs.validUntil ? 'true' : undefined,
                value: validUntil,
                onChange: e => { setValidUntil(e.target.value); clrPErr('validUntil'); }
              }),
              pErrs.validUntil ? jsx('small', { className: 'field__err', children: pErrs.validUntil }) : null
            ]
          }),
          editing ? jsxs('label', {
            className: 'field',
            children: [
              jsx('span', { children: 'Status' }),
              jsx('select', { className: 'select', id: 'prop-status', value: status, onChange: e => setStatus(e.target.value), children: [jsx('option', { value: '', children: 'Select status…' }), ...['Draft', 'Sent', 'Accepted', 'Declined'].map(v => jsx('option', { value: v, children: v }, v))] })
            ]
          }) : null,
          jsxs('div', {
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' },
                children: [
                  jsx('span', { style: { fontWeight: 600, fontSize: '13px' }, children: 'Deliverable Scope & Items *' }),
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--ghost',
                    style: { padding: '3px 8px', fontSize: '12px' },
                    onClick: addItem,
                    children: '+ Add Item'
                  })
                ]
              }),
              items.map((item, idx) => (
                jsxs('div', {
                  key: idx,
                  style: {
                    background: 'var(--bg-subtle, rgba(255,255,255,0.03))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: '8px',
                    padding: '12px',
                    marginBottom: '10px'
                  },
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' },
                      children: [
                        jsx('span', { style: { fontSize: '12px', opacity: 0.7 }, children: `Deliverable #${idx + 1}` }),
                        items.length > 1 && jsx('button', {
                          type: 'button',
                          style: { background: 'none', border: 'none', color: 'var(--red, #ef4444)', cursor: 'pointer', fontSize: '14px', padding: '0 4px' },
                          onClick: () => removeItem(idx),
                          title: 'Remove item',
                          children: '✕'
                        })
                      ]
                    }),
                    jsxs('label', {
                      className: 'field' + (pErrs[`item_${idx}_description`] ? ' is-bad' : ''),
                      'data-err-key': `item_${idx}_description`,
                      style: { marginBottom: '8px' },
                      children: [
                        jsx('span', { children: 'Deliverable Scope Description' }),
                        jsx('input', {
                          className: 'input',
                          'aria-invalid': pErrs[`item_${idx}_description`] ? 'true' : undefined,
                          value: item.description,
                          placeholder: 'e.g. React Native iOS & Android Vendor Application',
                          onChange: e => handleItemChange(idx, 'description', e.target.value)
                        }),
                        pErrs[`item_${idx}_description`] ? jsx('small', { className: 'field__err', children: pErrs[`item_${idx}_description`] }) : null
                      ]
                    }),
                    jsxs('div', {
                      className: 'fi-prop-grid',
                      style: { display: 'grid', gridTemplateColumns: '2fr 1fr 1.5fr', gap: '10px', alignItems: 'center' },
                      children: [
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { children: 'Rate (₹)' }),
                            jsx('input', {
                              type: 'number',
                              className: 'input',
                              value: item.rate,
                              placeholder: '0',
                              onChange: e => handleItemChange(idx, 'rate', e.target.value)
                            })
                          ]
                        }),
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { children: 'Quantity' }),
                            jsx('input', {
                              type: 'number',
                              className: 'input',
                              value: item.qty,
                              min: '1',
                              onChange: e => handleItemChange(idx, 'qty', e.target.value)
                            })
                          ]
                        }),
                        jsxs('div', {
                          style: { textAlign: 'right' },
                          children: [
                            jsx('span', { style: { display: 'block', fontSize: '11px', opacity: 0.6, marginBottom: '6px' }, children: 'Item Total' }),
                            jsx('span', {
                              style: { fontWeight: 600, fontSize: '13px', fontFamily: 'monospace' },
                              children: fmtINR((Number(item.rate) || 0) * (Number(item.qty) || 0))
                            })
                          ]
                        })
                      ]
                    })
                  ]
                })
              ))
            ]
          }),
          jsxs('div', {
            style: {
              background: 'var(--card-bg, rgba(255,255,255,0.05))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.1))',
              borderRadius: '8px',
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            },
            children: [
              jsx('span', { style: { fontWeight: 600 }, children: 'Total Scope Value' }),
              jsx('span', {
                style: { fontWeight: 700, fontSize: '16px', color: 'var(--accent, #6366f1)', fontFamily: 'monospace' },
                children: fmtINR(subtotal)
              })
            ]
          }),
          jsxs('label', {
            className: 'field',
            children: [
              jsx('span', { children: 'Commercial Notes / Terms (Optional)' }),
              jsx('textarea', {
                className: 'input',
                rows: 2,
                value: notes,
                placeholder: 'Payment milestones, validity clauses, and deliverable assumptions...',
                onChange: e => setNotes(e.target.value)
              })
            ]
          })
        ]
      })
    ]
  });
}

// ==========================================================================
// 8. TAX, BANKING & INVOICE SETTINGS VIEW (3 SECTIONS ON SINGLE PAGE)
// ==========================================================================
function FinanceSettingsView({ activeSection = 'invoiceSender' }) {
  const { activeBranch, locked, branches, defaultBranch } = useBranch();
  const branchParam = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const defaultNewBranch = locked && branches[0] ? branches[0] : (defaultBranch || branches[0] || '');
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingSec, setSavingSec] = useState(null);
  const [dbStatus, setDbStatus] = useState({ connected: false, name: 'connecting...' });
  const [gstRates, setGstRates] = useState([]);
  const [slabModal, setSlabModal] = useState(null); // null | { id: string|null }
  const [newRate, setNewRate] = useState({
    hsnCode: '',
    gstRate: '',
    taxType: '',
    serviceName: '',
    branch: defaultNewBranch,
    status: 'Active',
    isDefault: false
  });

  const dirtySecRef = useRef({ invoiceSender: false, bankDetails: false, gstSettings: false });
  const openSecRef = useRef({ invoiceSender: false, bankDetails: false, gstSettings: false });
  const prevBranchRef = useRef(branchParam);

  const loadData = async ({ silent = false, preserveDirty = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const qs = branchParam ? `?branch=${encodeURIComponent(branchParam)}` : '';
      const [sRes, hRes, gRes] = await Promise.all([
        fetch('/api/settings'),
        fetch('/api/health'),
        fetch(`/api/gst-rates${qs}`)
      ]);
      const sJson = await sRes.json();
      if (sJson.success && sJson.data) {
        if (preserveDirty && settingsRef.current) {
          setSettings((prev) => {
            const base = prev || settingsRef.current || {};
            const next = { ...sJson.data };
            for (const sec of ['invoiceSender', 'bankDetails', 'gstSettings']) {
              if (dirtySecRef.current[sec] || openSecRef.current[sec]) {
                next[sec] = base[sec];
              }
            }
            return next;
          });
        } else {
          setSettings(sJson.data);
        }
      }

      const hJson = await hRes.json();
      if (hJson.database) {
        setDbStatus({
          connected: hJson.database.connection === 'connected',
          name: hJson.database.name || 'aedentek_crm'
        });
      }

      const gJson = await gRes.json();
      if (gJson.success && gJson.data) setGstRates(gJson.data);
      await loadProfiles(!preserveDirty);
    } catch (err) {
      console.warn('Finance settings load error:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const [openSec, setOpenSec] = useState({ invoiceSender: false, bankDetails: false, gstSettings: false });
  openSecRef.current = openSec;
  const [profiles, setProfiles] = useState({ invoiceSender: [], bankDetails: [] });
  const [editingProf, setEditingProf] = useState({ invoiceSender: null, bankDetails: null });
  const [profileQ, setProfileQ] = useState('');
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;

  useEffect(() => {
    const handleSaveAll = () => saveAll();
    const handleSaveActive = () => saveSection(activeSectionRef.current);
    const handleReset = () => resetToCleanDefaults();
    window.addEventListener('financeSaveAllSettings', handleSaveAll);
    window.addEventListener('financeSaveActiveSettings', handleSaveActive);
    window.addEventListener('financeResetSettings', handleReset);
    return () => {
      window.removeEventListener('financeSaveAllSettings', handleSaveAll);
      window.removeEventListener('financeSaveActiveSettings', handleSaveActive);
      window.removeEventListener('financeResetSettings', handleReset);
    };
  }, []);

  useEffect(() => {
    const branchChanged = prevBranchRef.current !== branchParam;
    prevBranchRef.current = branchParam;
    if (branchChanged) {
      dirtySecRef.current = { invoiceSender: false, bankDetails: false, gstSettings: false };
    }
    loadData({ silent: Boolean(settingsRef.current), preserveDirty: !branchChanged && Boolean(settingsRef.current) });
  }, [branchParam]);

  useLiveSync((d) => {
    if (d && d.source === 'focus') return;
    loadData({ silent: true, preserveDirty: true });
  }, ['settings', 'gst-rates', 'settings-profiles', 'branches']);

  const updateField = (section, field, value) => {
    dirtySecRef.current[section] = true;
    setSettings(prev => ({
      ...prev,
      [section]: {
        ...(prev ? prev[section] : {}),
        [field]: value
      }
    }));
  };

  const saveSection = async (sectionKey) => {
    try {
      setSavingSec(sectionKey);
      const currentSettings = settingsRef.current;
      const payload = currentSettings ? currentSettings[sectionKey] : {};
      const res = await fetch(`/api/settings/${sectionKey}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        dirtySecRef.current[sectionKey] = false;
        const labels = {
          invoiceSender: 'Invoice Sender',
          bankDetails: 'Banking & Wire',
          gstSettings: 'GST & HSN Slabs'
        };
        toast(`${labels[sectionKey] || sectionKey} saved successfully`, { icon: 'check' });
      } else {
        toast(data.message || 'Error saving settings', { icon: 'alert' });
      }
    } catch (err) {
      toast('Failed to save settings: ' + err.message, { icon: 'alert' });
    } finally {
      setSavingSec(null);
    }
  };

  const saveAll = async () => {
    try {
      setSavingSec('all');
      const currentSettings = settingsRef.current;
      await Promise.all([
        fetch('/api/settings/invoiceSender', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentSettings?.invoiceSender || {})
        }),
        fetch('/api/settings/bankDetails', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentSettings?.bankDetails || {})
        }),
        fetch('/api/settings/gstSettings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentSettings?.gstSettings || {})
        })
      ]);
      toast('All 3 Finance & Tax Sections saved to MongoDB', { icon: 'check' });
    } catch (err) {
      toast('Failed to save settings: ' + err.message, { icon: 'alert' });
    } finally {
      setSavingSec(null);
    }
  };

  // ---- Saved profiles (Invoice Sender / Bank) with a single default ----
  const PROFILE_LABELS = { invoiceSender: 'invoice sender profile', bankDetails: 'bank account' };
  const loadProfiles = async (initEditing) => {
    try {
      const out = {};
      const brQ = branchParam ? `&branch=${encodeURIComponent(branchParam)}` : '';
      for (const type of ['invoiceSender', 'bankDetails']) {
        const r = await fetch(`/api/settings-profiles?type=${type}${brQ}`);
        const j = await r.json();
        out[type] = j.success ? j.data : [];
      }
      setProfiles(out);
      if (initEditing) {
        setEditingProf((prev) => ({
          invoiceSender: prev.invoiceSender || ((out.invoiceSender.find((x) => x.isDefault) || {})._id || null),
          bankDetails: prev.bankDetails || ((out.bankDetails.find((x) => x.isDefault) || {})._id || null)
        }));
      }
      return out;
    } catch (err) { return null; }
  };
  const refreshSettings = async (preserveDirty = false) => {
    try {
      const r = await fetch('/api/settings');
      const j = await r.json();
      if (j.success && j.data) {
        if (preserveDirty && settingsRef.current) {
          setSettings((prev) => {
            const base = prev || settingsRef.current || {};
            const next = { ...j.data };
            for (const sec of ['invoiceSender', 'bankDetails', 'gstSettings']) {
              if (dirtySecRef.current[sec] || openSecRef.current[sec]) {
                next[sec] = base[sec];
              }
            }
            return next;
          });
        } else {
          setSettings(j.data);
        }
      }
    } catch (e) {}
  };
  const saveProfile = async (type, asNew) => {
    const data = (settingsRef.current && settingsRef.current[type]) || {};
    const id = asNew ? null : editingProf[type];
    try {
      setSavingSec(type);
      const res = await fetch(id ? `/api/settings-profiles/${id}` : '/api/settings-profiles', {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { data, branch: data.crmBranch || defaultNewBranch } : { type, data, branch: data.crmBranch || defaultNewBranch })
      });
      const j = await res.json();
      if (res.ok && j.success) {
        dirtySecRef.current[type] = false;
        toast(id ? 'Profile updated' : 'New profile saved', { icon: 'check' });
        setEditingProf((prev) => ({ ...prev, [type]: j.data._id }));
        await loadProfiles();
        await refreshSettings(true);
      } else {
        toast(j.message || 'Could not save the profile', { icon: 'alert' });
      }
    } catch (err) {
      toast('Failed to save profile: ' + err.message, { icon: 'alert' });
    } finally {
      setSavingSec(null);
    }
  };
  const startNewProfile = (type) => {
    dirtySecRef.current[type] = false;
    const cur = (settingsRef.current && settingsRef.current[type]) || {};
    const blank = {};
    Object.keys(cur).forEach((k) => { blank[k] = typeof cur[k] === 'string' ? '' : cur[k]; });
    blank.crmBranch = defaultNewBranch;
    const next = { ...(settingsRef.current || {}), [type]: blank };
    settingsRef.current = next;
    setSettings(next);
    setEditingProf((prev) => ({ ...prev, [type]: null }));
    setOpenSec((s) => ({ ...s, [type]: true }));
    scrollTo(type === 'invoiceSender' ? 'sec-invoice-sender' : 'sec-banking-wire');
  };
  const editProfile = (type, prof) => {
    dirtySecRef.current[type] = false;
    const next = { ...(settingsRef.current || {}), [type]: { ...(prof.data || {}), crmBranch: (prof.data && prof.data.crmBranch) || prof.branch || defaultNewBranch } };
    settingsRef.current = next;
    setSettings(next);
    setEditingProf((prev) => ({ ...prev, [type]: prof._id }));
    setOpenSec((s) => ({ ...s, [type]: true }));
    scrollTo(type === 'invoiceSender' ? 'sec-invoice-sender' : 'sec-banking-wire');
  };
  const makeDefaultProfile = async (type, prof) => {
    try {
      const res = await fetch(`/api/settings-profiles/${prof._id}/default`, { method: 'POST' });
      const j = await res.json();
      if (res.ok && j.success) { toast(j.message || 'Default updated', { icon: 'check' }); await loadProfiles(); await refreshSettings(true); }
      else toast(j.message || 'Could not set the default', { icon: 'alert' });
    } catch (err) { toast('Error: ' + err.message, { icon: 'alert' }); }
  };
  const deleteProfileRow = async (type, prof) => {
    const extra = prof.isDefault && profiles[type].length > 1 ? ' The next profile will become the default.' : '';
    if (!(await window.themedConfirm(`Delete this ${PROFILE_LABELS[type]} (${prof.label || 'unnamed'})?${extra}`))) return;
    try {
      const res = await fetch(`/api/settings-profiles/${prof._id}`, { method: 'DELETE' });
      const j = await res.json();
      if (res.ok && j.success) {
        toast('Profile deleted', { icon: 'trash' });
        const out = await loadProfiles();
        await refreshSettings();
        if (editingProf[type] === prof._id) {
          const def = out && out[type] && out[type].find((x) => x.isDefault);
          if (def) editProfile(type, def); else startNewProfile(type);
        }
      } else toast(j.message || 'Could not delete the profile', { icon: 'alert' });
    } catch (err) { toast('Error: ' + err.message, { icon: 'alert' }); }
  };
  const setDefaultSlab = async (slab) => {
    try {
      const res = await fetch(`/api/gst-rates/${slab._id}/default`, { method: 'POST' });
      const j = await res.json();
      if (res.ok && j.success) {
        toast('Default GST slab updated', { icon: 'check' });
        const gRes = await fetch(`/api/gst-rates${branchParam ? `?branch=${encodeURIComponent(branchParam)}` : ''}`); const gJson = await gRes.json(); if (gJson.data) setGstRates(gJson.data);
        await refreshSettings();
      } else toast(j.message || 'Could not set the default slab', { icon: 'alert' });
    } catch (err) { toast('Error: ' + err.message, { icon: 'alert' }); }
  };
  const thumb = (src, alt) => (src && /^(data:image|https?:|\/)/.test(src) ? jsx('img', { className: 'tl-thumb', src, alt: alt || 'logo' }) : null);
  const defaultPill = (isDef) => isDef
    ? jsx('span', { className: 'tl-default-pill', children: 'Default' })
    : jsx('span', { style: { color: 'var(--faint)' }, children: '—' });
  const profileListCard = (type, title, sub, heads, cells) => {
    const q = profileQ.trim().toLowerCase();
    const all = profiles[type];
    const list = q
      ? all.filter((pr) => (cells(pr.data || {})
          .map((c) => (c && typeof c === 'object') ? '' : String(c == null ? '' : c))
          .join(' ')).toLowerCase().includes(q))
      : all;
    // Heading + subtitle intentionally not shown: the tab already names the section.
    return jsxs(Card, {
    flush: true,
    tools: jsxs('div', {
      style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      children: [
        jsx(SearchInput, { value: profileQ, onChange: setProfileQ, placeholder: 'Search ' + title.toLowerCase().replace('saved ', '') + '\u2026', 'aria-label': 'Search saved profiles' }),
        jsx('button', {
          type: 'button', className: 'btn btn--sm btn--primary', onClick: () => startNewProfile(type),
          children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'New profile'] })
        })
      ]
    }),
    children: jsx('div', {
      className: 'table-wrap',
      children: jsxs('table', {
        className: 'table',
        children: [
          jsx('thead', { children: jsxs('tr', { children: [jsx('th', { children: 'S NO' }), ...heads.map((h) => jsx('th', { children: h }, h)), jsx('th', { children: 'Default' }), jsx('th', { children: 'Actions' })] }) }),
          jsx('tbody', {
            children: list.length
              ? list.map((pr, i) => jsxs('tr', {
                  className: editingProf[type] === pr._id ? 'is-editing-row' : '',
                  children: [
                    jsx('td', { children: jsx('span', { className: 'sno-pill ' + (i < 3 ? 'sno-pill--top' : 'sno-pill--normal'), children: i + 1 }) }),
                    ...cells(pr.data || {}).map((c, k) => jsx('td', { children: (c && typeof c === 'object') ? c : (c || '—') }, k)),
                    jsx('td', { children: defaultPill(pr.isDefault) }),
                    jsx('td', { children: jsxs('div', { className: 'tl-act-slots', children: [
                      pr.isDefault ? jsx('span', { className: 'tl-act-slot', 'aria-hidden': 'true' }) : jsx('button', { type: 'button', title: 'Set as default', 'aria-label': 'Set as default', className: 'btn btn--sm', onClick: () => makeDefaultProfile(type, pr), children: 'Set as default' }),
                      jsx('button', { type: 'button', title: 'Edit profile', 'aria-label': 'Edit profile', className: 'btn btn--sm', onClick: () => editProfile(type, pr), children: 'Edit' }),
                      jsx('button', { type: 'button', title: 'Delete profile', 'aria-label': 'Delete profile', className: 'btn btn--sm', onClick: () => deleteProfileRow(type, pr), children: 'Delete' })
                    ] }) })
                  ]
                }, pr._id))
              : all.length
                ? [jsx('tr', { key: 'nofound', children: jsx('td', { colSpan: heads.length + 3, className: 'cd-empty-td', style: { textAlign: 'center', padding: '28px 24px' }, children: `No saved profiles match \u201C${profileQ.trim()}\u201D.` }) })]
                : [jsx('tr', { key: 'empty', children: jsx('td', { colSpan: heads.length + 3, className: 'cd-empty-td', style: { textAlign: 'center', padding: '28px 24px' }, children: 'No saved profiles yet. Fill the form above and save to create the first one - it becomes the default.' }) })]
          })
        ]
      })
    })
  });
};

  const clearSavedRecord = async (key) => {
    const names = { invoiceSender: 'invoice sender profile', bankDetails: 'bank account' };
    if (!(await window.themedConfirm(`Delete the saved ${names[key] || 'record'}? Its details will be cleared.`))) return;
    const cur = (settingsRef.current && settingsRef.current[key]) || {};
    const blank = {};
    Object.keys(cur).forEach(k => { blank[k] = typeof cur[k] === 'string' ? '' : cur[k]; });
    const next = { ...(settingsRef.current || {}), [key]: blank };
    settingsRef.current = next;
    setSettings(next);
    await saveSection(key);
  };

  const resetToCleanDefaults = async () => {
    if (!(await window.themedConfirm('Reset all 3 Finance sections to clean non-static defaults?'))) return;
    try {
      const res = await fetch('/api/settings/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setSettings(data.data);
        toast('Finance settings reset to non-static defaults', { icon: 'check' });
      }
    } catch (err) {
      toast('Error resetting settings', { icon: 'alert' });
    }
  };

  const handleAddGstRate = async (ev) => {
    if (ev) ev.preventDefault();
    if (!newRate.hsnCode || !newRate.serviceName || newRate.gstRate === '') {
      toast('Please enter HSN/SAC code, description, and GST rate', { icon: 'alert' });
      return;
    }
    try {
      const editingId = slabModal && slabModal.id;
      const res = await fetch(editingId ? `/api/gst-rates/${editingId}` : '/api/gst-rates', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newRate,
          gstRate: Number(newRate.gstRate)
        })
      });
      const data = await res.json();
      if (data.success) {
        toast(editingId ? 'GST slab updated' : 'Statutory GST Slab created', { icon: 'check' });
        setSlabModal(null);
        setNewRate({ hsnCode: '', gstRate: '', taxType: '', serviceName: '', branch: defaultNewBranch, status: 'Active', isDefault: false });
        const gRes = await fetch(`/api/gst-rates${branchParam ? `?branch=${encodeURIComponent(branchParam)}` : ''}`);
        const gData = await gRes.json();
        if (gData.data) setGstRates(gData.data);
      } else {
        toast(data.message || 'Error creating slab', { icon: 'alert' });
      }
    } catch (err) {
      toast('Error adding GST slab: ' + err.message, { icon: 'alert' });
    }
  };

  const handleDeleteGstRate = async (id) => {
    if (!(await window.themedConfirm('Delete this GST slab?'))) return;
    try {
      const res = await fetch(`/api/gst-rates/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast('GST Slab deleted', { icon: 'check' });
        setGstRates(prev => prev.filter(r => r._id !== id));
      }
    } catch (err) {
      toast('Error deleting slab', { icon: 'alert' });
    }
  };

  const curSender = settings?.invoiceSender || {};
  const curBank = settings?.bankDetails || {};
  const curGst = settings?.gstSettings || {};

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return jsxs('div', {
    className: 'admin-hub finance-settings-hub',
    style: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', width: '100%', gap: '24px', marginTop: '14px' },
    children: [
      // SECTION 1: INVOICE SENDER & COMPANY COORDINATES
      jsx('div', {
        id: 'sec-invoice-sender',
        className: 'fin-sec',
        style: { display: activeSection === 'invoiceSender' ? 'block' : 'none', width: '100%' },
        children: [jsxs(Card, {
          title: 'Invoice Sender & Corporate Coordinates',
          tools: jsx('button', {
            type: 'button',
            className: 'btn btn--sm tl-chev' + (openSec.invoiceSender ? ' is-open' : ''),
            title: openSec.invoiceSender ? 'Collapse form' : 'Expand form', 'aria-label': openSec.invoiceSender ? 'Collapse form' : 'Expand form', 'aria-expanded': !!openSec.invoiceSender,
            onClick: () => setOpenSec(s => ({ ...s, invoiceSender: !s.invoiceSender })),
            children: jsx('svg', { className: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', children: jsx('polyline', { points: '6 9 12 15 18 9' }) })
          }),
          children: [
            jsxs('div', {
              style: { display: openSec.invoiceSender ? 'grid' : 'none', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', padding: '16px 0' },
              children: [
                jsxs('label', {
                  className: 'field',
                  style: { gridColumn: 'span 2' },
                  children: [
                    jsx('span', { children: 'Company / Issuer Legal Name *' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyName || '',
                      placeholder: 'Registered business legal name',
                      onChange: e => updateField('invoiceSender', 'companyName', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Corporate entity appearing on invoices and official quotations' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Tagline / Subtitle' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyTagline || '',
                      placeholder: 'e.g. Enterprise Cloud & Architecture Solutions',
                      onChange: e => updateField('invoiceSender', 'companyTagline', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Corporate branding subtitle or business domain' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Profile Status' }),
                    jsxs('select', {
                      className: 'input',
                      value: curSender.status || 'Active',
                      onChange: e => updateField('invoiceSender', 'status', e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Select status…' }),
                        jsx('option', { value: 'Active', children: 'Active Profile' }),
                        jsx('option', { value: 'Secondary', children: 'Secondary Profile' })
                      ]
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Active issuer profile used for new invoices' })
                  ]
                }),
                jsx(BranchSelectField, { allowAll: true, label: 'Branch', value: curSender.crmBranch !== undefined ? curSender.crmBranch : defaultNewBranch, onChange: e => updateField('invoiceSender', 'crmBranch', e.target.value) }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Authorized Signatory / Contact Person' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyContactPerson || '',
                      placeholder: 'e.g. Rahul Sen',
                      onChange: e => updateField('invoiceSender', 'companyContactPerson', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Officer handling billing communications' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Corporate Billing Email *' }),
                    jsx('input', {
                      type: 'email',
                      className: 'input',
                      value: curSender.companyEmail || '',
                      placeholder: 'billing@company.com',
                      onChange: e => updateField('invoiceSender', 'companyEmail', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Primary email receiving invoice correspondence' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Company Hotline / Phone' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyPhone || '',
                      placeholder: '+91 (022) 6123-4567',
                      onChange: e => updateField('invoiceSender', 'companyPhone', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Contact telephone appearing on printable documents' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Statutory GSTIN' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyGst || '',
                      placeholder: '15-character GSTIN (e.g. 27AAFCO1234F1Z8)',
                      onChange: e => updateField('invoiceSender', 'companyGst', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'State-registered Goods & Services Tax Identifier' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Income Tax PAN' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyPan || '',
                      placeholder: '10-character PAN (e.g. AAFCO1234F)',
                      onChange: e => updateField('invoiceSender', 'companyPan', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Permanent Account Number for statutory compliance' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  style: { gridColumn: 'span 2' },
                  children: [
                    jsx('span', { children: 'Registered Corporate Street Address *' }),
                    jsx('textarea', {
                      className: 'input',
                      rows: 3,
                      value: curSender.companyAddress || '',
                      placeholder: 'Full physical registered business address...',
                      onChange: e => updateField('invoiceSender', 'companyAddress', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Full registered corporate address shown in header of invoices and propagations' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Authorised Signatory Name' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.signatoryName || '',
                      placeholder: 'e.g. Rahul Sen',
                      onChange: e => updateField('invoiceSender', 'signatoryName', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Name printed below invoice signature seal block' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Signatory Designation / Capacity' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.signatoryDesignation || '',
                      placeholder: 'e.g. Authorised Signatory, Managing Director',
                      onChange: e => updateField('invoiceSender', 'signatoryDesignation', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Corporate signing capacity' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Company Brand Logo (URL / Base64)' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.companyLogo || '',
                      placeholder: 'https://... or Base64 data URL',
                      onChange: e => updateField('invoiceSender', 'companyLogo', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'High-resolution PNG or SVG logo for invoice branding' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Official Company Seal & Signature (URL / Base64)' }),
                    jsx('input', {
                      className: 'input',
                      value: curSender.signatorySeal || '',
                      placeholder: 'https://... or digital signature stamp',
                      onChange: e => updateField('invoiceSender', 'signatorySeal', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Digital signature stamp displayed on invoice sign-off' })
                  ]
                })
              ]
            }),
            jsxs('div', {
              className: 'form-save-row',
              style: { display: openSec.invoiceSender ? 'flex' : 'none' },
              children: [
                editingProf.invoiceSender ? jsx('button', { type: 'button', className: 'btn btn--ghost', disabled: savingSec === 'invoiceSender', onClick: () => startNewProfile('invoiceSender'), children: 'Cancel' }) : null,
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  disabled: savingSec === 'invoiceSender',
                  onClick: () => saveProfile('invoiceSender', false),
                  children: savingSec === 'invoiceSender' ? 'Saving...' : (editingProf.invoiceSender ? 'Update profile' : 'Save profile')
                })
              ]
            })
          ]
        }),
        profileListCard('invoiceSender', 'Saved Invoice Sender Profiles', 'Pick one as the default - new invoices and templates use it.', ['Logo', 'Company', 'Contact Person', 'Billing Email', 'Branch', 'GSTIN'], (d) => [thumb(d.companyLogo, 'Company logo'), d.companyName, d.companyContactPerson, d.companyEmail, d.crmBranch || 'All Branches', d.companyGst])
      ]
      }),

      // SECTION 2: BANKING & WIRE REMITTANCE DETAILS
      jsx('div', {
        id: 'sec-banking-wire',
        className: 'fin-sec',
        style: { display: activeSection === 'bankDetails' ? 'block' : 'none', width: '100%' },
        children: [jsxs(Card, {
          title: 'Banking & Wire Remittance Details',
          tools: jsx('button', {
            type: 'button',
            className: 'btn btn--sm tl-chev' + (openSec.bankDetails ? ' is-open' : ''),
            title: openSec.bankDetails ? 'Collapse form' : 'Expand form', 'aria-label': openSec.bankDetails ? 'Collapse form' : 'Expand form', 'aria-expanded': !!openSec.bankDetails,
            onClick: () => setOpenSec(s => ({ ...s, bankDetails: !s.bankDetails })),
            children: jsx('svg', { className: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', children: jsx('polyline', { points: '6 9 12 15 18 9' }) })
          }),
          children: [
            jsxs('div', {
              style: { display: openSec.bankDetails ? 'grid' : 'none', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', padding: '16px 0' },
              children: [
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Clearing Bank Name *' }),
                    jsx('input', {
                      className: 'input',
                      value: curBank.bankName || '',
                      placeholder: 'e.g. HDFC Bank Ltd',
                      onChange: e => updateField('bankDetails', 'bankName', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Scheduled commercial bank for inward settlement' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Account Beneficiary Name *' }),
                    jsx('input', {
                      className: 'input',
                      value: curBank.accountName || '',
                      placeholder: 'Legal corporate account payee name',
                      onChange: e => updateField('bankDetails', 'accountName', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Exact payee name matching banking KYC records' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Account Type *' }),
                    jsxs('select', {
                      className: 'input',
                      value: curBank.accountType || '',
                      onChange: e => updateField('bankDetails', 'accountType', e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Select account type…' }),
                        jsx('option', { value: 'Current', children: 'Current Account' }),
                        jsx('option', { value: 'Savings', children: 'Savings Account' })
                      ]
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Commercial Current or Settlement Account' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Account Number *' }),
                    jsx('input', {
                      className: 'input',
                      style: { fontFamily: 'monospace' },
                      value: curBank.accountNumber || '',
                      placeholder: 'e.g. 50200083921840',
                      onChange: e => updateField('bankDetails', 'accountNumber', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Primary settlement account number' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'IFSC / RTGS Code *' }),
                    jsx('input', {
                      className: 'input',
                      style: { fontFamily: 'monospace' },
                      value: curBank.ifsc || '',
                      placeholder: 'e.g. HDFC0000240',
                      onChange: e => updateField('bankDetails', 'ifsc', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: '11-character Indian Financial System Code' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'SWIFT / BIC Routing Code' }),
                    jsx('input', {
                      className: 'input',
                      style: { fontFamily: 'monospace' },
                      value: curBank.swiftCode || '',
                      placeholder: 'e.g. HDFCINBB',
                      onChange: e => updateField('bankDetails', 'swiftCode', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'For cross-border international remittances' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Settlement Account Status' }),
                    jsxs('select', {
                      className: 'input',
                      value: curBank.status || 'Active',
                      onChange: e => updateField('bankDetails', 'status', e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Select status…' }),
                        jsx('option', { value: 'Active', children: 'Active Primary' }),
                        jsx('option', { value: 'Secondary', children: 'Secondary Account' })
                      ]
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Primary account shown on customer invoices' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Bank Branch Name' }),
                    jsx('input', {
                      className: 'input',
                      value: curBank.branch || '',
                      placeholder: 'e.g. Fort Mumbai Branch',
                      onChange: e => updateField('bankDetails', 'branch', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Local branch name of the bank' })
                  ]
                }),
                jsx(BranchSelectField, { allowAll: true, label: 'Office Branch', value: curBank.crmBranch !== undefined ? curBank.crmBranch : defaultNewBranch, onChange: e => updateField('bankDetails', 'crmBranch', e.target.value) }),
                jsxs('label', {
                  className: 'field',
                  style: { gridColumn: 'span 2' },
                  children: [
                    jsx('span', { children: 'Branch Physical Address' }),
                    jsx('textarea', {
                      className: 'input',
                      rows: 2,
                      value: curBank.bankAddress || '',
                      placeholder: 'Branch street and city address...',
                      onChange: e => updateField('bankDetails', 'bankAddress', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Physical bank location for wire clearing documentation' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Instant UPI VPA / ID' }),
                    jsx('input', {
                      className: 'input',
                      value: curBank.upiId || '',
                      placeholder: 'company@hdfcbank or business VPA',
                      onChange: e => updateField('bankDetails', 'upiId', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'UPI identifier for instant settlement in India' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'UPI Payment QR Code (Data URL / Image)' }),
                    jsx('input', {
                      className: 'input',
                      value: curBank.qrCode || '',
                      placeholder: 'https://... or Base64 QR image',
                      onChange: e => updateField('bankDetails', 'qrCode', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Scan & Pay QR code rendered on customer invoices' })
                  ]
                })
              ]
            }),
            jsxs('div', {
              className: 'form-save-row',
              style: { display: openSec.bankDetails ? 'flex' : 'none' },
              children: [
                editingProf.bankDetails ? jsx('button', { type: 'button', className: 'btn btn--ghost', disabled: savingSec === 'bankDetails', onClick: () => startNewProfile('bankDetails'), children: 'Cancel' }) : null,
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  disabled: savingSec === 'bankDetails',
                  onClick: () => saveProfile('bankDetails', false),
                  children: savingSec === 'bankDetails' ? 'Saving...' : (editingProf.bankDetails ? 'Update profile' : 'Save profile')
                })
              ]
            })
          ]
        }),
        profileListCard('bankDetails', 'Saved Bank Accounts', 'Pick one as the default - new invoices and templates print it.', ['UPI QR', 'Bank', 'Account Name', 'Account No.', 'Branch', 'IFSC'], (d) => [thumb(d.qrCode, 'UPI QR'), d.bankName, d.accountName, d.accountNumber, d.crmBranch || 'All Branches', d.ifsc])
      ]
      }),

      // SECTION 3: STATUTORY GST & HSN TAX SLABS
      jsx('div', {
        id: 'sec-gst-slabs',
        className: 'fin-sec',
        style: { display: activeSection === 'gstSettings' ? 'block' : 'none', width: '100%' },
        children: [jsxs(Card, {
          title: 'Statutory GST & HSN Tax Slabs',
          tools: jsx('button', {
            type: 'button',
            className: 'btn btn--sm tl-chev' + (openSec.gstSettings ? ' is-open' : ''),
            title: openSec.gstSettings ? 'Collapse form' : 'Expand form', 'aria-label': openSec.gstSettings ? 'Collapse form' : 'Expand form', 'aria-expanded': !!openSec.gstSettings,
            onClick: () => setOpenSec(s => ({ ...s, gstSettings: !s.gstSettings })),
            children: jsx('svg', { className: 'ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', children: jsx('polyline', { points: '6 9 12 15 18 9' }) })
          }),
          children: [
            jsxs('div', {
              style: { display: openSec.gstSettings ? 'grid' : 'none', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px', padding: '16px 0' },
              children: [
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Default HSN / SAC Code' }),
                    jsx('input', {
                      className: 'input',
                      value: curGst.defaultHsn || '',
                      placeholder: 'e.g. 998314',
                      onChange: e => updateField('gstSettings', 'defaultHsn', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Default Service Accounting Code applied to new invoice items' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Default Statutory GST Rate (%)' }),
                    jsx('input', {
                      type: 'number',
                      className: 'input',
                      value: curGst.defaultGstRate ?? '',
                      placeholder: '18',
                      onChange: e => updateField('gstSettings', 'defaultGstRate', Number(e.target.value))
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Standard rate (e.g. 18% splits to 9% CGST + 9% SGST)' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Default Tax Regime' }),
                    jsxs('select', {
                      className: 'input',
                      value: curGst.defaultTaxType || '',
                      onChange: e => updateField('gstSettings', 'defaultTaxType', e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Select default tax regime…' }),
                        jsx('option', { value: 'CGST+SGST', children: 'CGST (9%) + SGST (9%) — Intra-State' }),
                        jsx('option', { value: 'IGST', children: 'IGST (18%) — Inter-State' }),
                        jsx('option', { value: 'Export LUT', children: 'Export LUT (0% Zero-Rated)' })
                      ]
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Initial tax category selected for new client invoices' })
                  ]
                }),
                jsxs('label', {
                  className: 'field',
                  children: [
                    jsx('span', { children: 'Export LUT / Bond Reference Number' }),
                    jsx('input', {
                      className: 'input',
                      value: curGst.lutNumber || '',
                      placeholder: 'e.g. ARN-AD270824001928K',
                      onChange: e => updateField('gstSettings', 'lutNumber', e.target.value)
                    }),
                    jsx('small', { className: 'admin-field-desc', children: 'Letter of Undertaking reference for zero-rated export supplies' })
                  ]
                })
              ]
            }),
            jsxs('div', {
              className: 'form-save-row',
              style: { display: openSec.gstSettings ? 'flex' : 'none' },
              children: [
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  disabled: savingSec === 'gstSettings',
                  onClick: () => saveSection('gstSettings'),
                  children: savingSec === 'gstSettings' ? 'Saving...' : 'Save GST Settings'
                })
              ]
            })
          ]
        }),

        // Live GST Tax Slabs Directory Table (its own container)
        jsxs(Card, {
          className: 'gst-list-card',
          // Heading + subtitle intentionally not shown: the tab already names the section.
          tools: jsx('button', {
            type: 'button',
            className: 'btn btn--sm btn--primary',
            onClick: () => { setNewRate({ hsnCode: '', gstRate: '', taxType: '', serviceName: '', branch: defaultNewBranch, status: 'Active', isDefault: false }); setSlabModal({ id: null }); },
            children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Slab'] })
          }),
          flush: true,
          children: [
            jsxs('div', {
              style: {},
              children: [
                jsxs('div', {
                  className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table admin-tax-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { children: 'S NO' }),
                            jsx('th', { children: 'HSN / SAC' }),
                            jsx('th', { children: 'Service / Item Description' }),
                            jsx('th', { children: 'Branch' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'Rate (%)' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'CGST' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'SGST' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'IGST' }),
                            jsx('th', { children: 'Tax Classification' }),
                            jsx('th', { children: 'Status' }),
                            jsx('th', { children: 'Default' }),
                            jsx('th', { style: { textAlign: 'center' }, children: 'Action' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: gstRates.length === 0 ? jsx('tr', {
                          children: jsx('td', {
                            colSpan: 12,
                            className: 'cd-empty-td',
                            style: { textAlign: 'center', padding: '28px 24px' },
                            children: 'No custom GST slabs configured.'
                          })
                        }) : gstRates.map((r, __i) => jsxs('tr', {
                          key: r._id,
                          children: [
 jsx('td', { children: jsx('span', { className: 'sno-pill ' + (__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'), children: __i + 1 }) }),
                            jsx('td', { style: { fontFamily: 'monospace', fontWeight: 600 }, children: r.hsnCode }),
                            jsx('td', { children: r.serviceName }),
                            jsx('td', { children: jsx(StatusPill, { kind: r.branch && r.branch !== 'All Branches' ? 'cobalt' : 'slate', children: r.branch || 'All Branches' }) }),
                            jsx('td', { style: { textAlign: 'right', fontWeight: 700 }, children: `${r.gstRate}%` }),
                            jsx('td', { style: { textAlign: 'right', fontFamily: 'monospace' }, children: `${r.cgst ?? r.gstRate / 2}%` }),
                            jsx('td', { style: { textAlign: 'right', fontFamily: 'monospace' }, children: `${r.sgst ?? r.gstRate / 2}%` }),
                            jsx('td', { style: { textAlign: 'right', fontFamily: 'monospace' }, children: `${r.igst ?? r.gstRate}%` }),
                            jsx('td', {
                              children: jsx('span', {
                                className: `admin-tax-badge ${r.taxType === 'Standard' ? 'standard' : r.taxType === 'Zero-Rated' ? 'zero' : 'exempt'}`,
                                children: r.taxType
                              })
                            }),
                            jsx('td', {
                              children: jsx('span', {
                                style: { color: r.status === 'Active' ? '#10b981' : '#94a3b8', fontSize: '12px', fontWeight: 600 },
                                children: r.status
                              })
                            }),
                            jsx('td', { children: defaultPill(r.isDefault) }),
                            jsx('td', {
                              style: { textAlign: 'center' },
                              children: jsxs('div', { style: { display: 'inline-flex', gap: 6 }, children: [
                                r.isDefault || r.status === 'Inactive' ? null : jsx('button', {
                                  type: 'button',
                                  className: 'action-btn',
                                  title: 'Set as default',
                                  'aria-label': 'Set as default',
                                  onClick: () => setDefaultSlab(r),
                                  children: 'Set as default'
                                }),
                                jsx('button', {
                                  type: 'button',
                                  className: 'action-btn action-btn--edit',
                                  title: 'Edit GST Rate',
                                  'aria-label': 'Edit GST Rate',
                                  onClick: () => { setNewRate({ hsnCode: r.hsnCode || '', gstRate: r.gstRate, taxType: r.taxType || 'Standard', serviceName: r.serviceName || '', branch: r.branch || defaultNewBranch, status: r.status || 'Active', isDefault: !!r.isDefault }); setSlabModal({ id: r._id }); },
                                  children: jsx(Icon, { name: 'edit' })
                                }),
                                jsx('button', {
                                  type: 'button',
                                  className: 'action-btn action-btn--delete',
                                  title: 'Delete GST Rate',
                                  'aria-label': 'Delete GST Rate',
                                  onClick: () => handleDeleteGstRate(r._id),
                                  children: jsx(Icon, { name: 'trash' })
                                })
                              ] })
                            })
                          ]
                        }, r._id))
                      })
                    ]
                  })
                })
              ]
            })
          ]
        }),
        slabModal && jsx('div', {
          className: 'tl-dialog-scrim',
          onMouseDown: (e) => { if (e.target === e.currentTarget) setSlabModal(null); },
          children: jsxs('form', {
            className: 'tl-form-modal',
            onSubmit: handleAddGstRate,
            children: [
              jsx('h3', { children: slabModal.id ? 'Edit GST Slab' : 'Add GST Slab' }),
              jsxs('div', { className: 'tl-form-modal__grid', children: [
                jsxs('label', { className: 'field', children: [jsx('span', { children: 'HSN / SAC Code *' }), jsx('input', { className: 'input', required: true, value: newRate.hsnCode, placeholder: 'e.g. 998315', onChange: (e) => setNewRate({ ...newRate, hsnCode: e.target.value }) })] }),
                jsxs('label', { className: 'field', children: [jsx('span', { children: 'GST Rate (%) *' }), jsx('input', { className: 'input', required: true, type: 'number', min: 0, max: 100, step: '0.01', value: newRate.gstRate, placeholder: '18', onChange: (e) => setNewRate({ ...newRate, gstRate: e.target.value }) })] }),
                jsxs('label', { className: 'field span-2', children: [jsx('span', { children: 'Service Description *' }), jsx('input', { className: 'input', required: true, value: newRate.serviceName, placeholder: 'e.g. Cloud Hosting & DevOps', onChange: (e) => setNewRate({ ...newRate, serviceName: e.target.value }) })] }),
                jsxs('label', { className: 'field', children: [jsx('span', { children: 'Tax Type' }), jsxs('select', { className: 'select', value: newRate.taxType, onChange: (e) => setNewRate({ ...newRate, taxType: e.target.value }), children: ['Standard', 'Zero-Rated', 'Exempted'].map((o) => jsx('option', { value: o, children: o }, o)) })] }),
                jsx(BranchSelectField, { allowAll: true, label: 'Branch', value: newRate.branch, onChange: (e) => setNewRate({ ...newRate, branch: e.target.value }) }),
                jsxs('label', { className: 'field', children: [jsx('span', { children: 'Status' }), jsxs('select', { className: 'select', value: newRate.status, onChange: (e) => setNewRate({ ...newRate, status: e.target.value }), children: ['Active', 'Inactive'].map((o) => jsx('option', { value: o, children: o }, o)) })] })
              ] }),
              jsxs('div', { className: 'tl-dialog__actions', children: [
                jsx('button', { type: 'button', className: 'tl-dialog__btn', onClick: () => setSlabModal(null), children: 'Cancel' }),
                jsx('button', { type: 'submit', className: 'tl-dialog__btn tl-dialog__btn--primary', children: slabModal.id ? 'Save Changes' : 'Add Slab' })
              ] })
            ]
          })
        })
      ]
      })
    ]
  });
}

// ==========================================================================
// 9. MAIN FINANCE VIEW COMPONENT (EXPORT DEFAULT)
// ==========================================================================
// ==========================================================================
// TEMPLATE SELECTION PAGE (separate route: /finance/templates)
// A selectable A4 layout gallery + live preview. Three GENUINELY DIFFERENT
// templates (Classic / Retail Light / Settlement Fintech), each a distinct
// visual design of the INV-2026-0121 document.
// ==========================================================================

// --- Spec brand tokens ---
const SPEC = {
  indigo: '#4d33b6', slate: '#0f172a', slate2: '#1e293b',
  cyan: '#06b6d4', surface: '#f8fafc', border: '#e2e8f0',
  text: '#0f172a', muted: '#64748b', label: '#475569',
  amberBg: 'rgba(245,158,11,0.14)', amberFg: '#b45309', green: '#047857',
};

// PDF-style INR (2 decimals, no leading space)
const specMoney = (v) => '\u20b9' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const specPan = (gst, explicit) => explicit || (gst && gst.length >= 15 ? gst.slice(2, 12) : '');

// Neutral placeholders (no hard-coded company, client or bank data). Live data from
// Settings (issuer + bank) is merged in at runtime. The template preview itself stays
// neutral: no real invoice / quotation values are pulled in.
const SPEC_SAMPLE_INVOICE = {
  _id: 'spec-inv', invoiceNumber: '', clientName: '', clientOffice: '',
  gstCategory: '', gstType: '', issueDate: '', dueDate: '',
  hsn: '', subtotal: 0, gstAmount: 0, paidAmount: 0, totalAmount: 0, balance: 0, status: 'Draft',
  items: [{ sNo: 1, description: '', hsn: '', price: 0, qty: 0, total: 0 }],
  companyName: '', companyAddress: '', companyGst: '', companyPan: '',
  issuerOffice: '', issuerPhone: '', issuerEmail: '', signatoryName: '', signatoryDesignation: '',
  bankDetails: {}
};
const SPEC_SAMPLE_QUOTATION = {
  _id: 'spec-prp', propagationNumber: '', quotationNumber: '', clientName: '', clientOffice: '',
  title: '', issueDate: '', validUntil: '',
  subtotal: 0, tax: 0, total: 0, status: 'Draft',
  items: [{ description: '', qty: 0, rate: 0, amount: 0 }],
  companyName: '', companyAddress: '', companyGst: '', companyPan: '',
  issuerOffice: '', issuerPhone: '', issuerEmail: '', signatoryName: '', signatoryDesignation: '',
  bankDetails: {}
};

// Per-template VISUAL DESIGN (three genuinely different A4 templates)
const TMPL_VIS = {
  classic: {
    id: 'classic',
    name: 'Classic Corporate', tag: 'Invoice - A4', accent: SPEC.indigo, kind: 'invoice',
    headerVariant: 'dark', quoteHeaderVariant: 'dark',
    cardBg: SPEC.surface, cardBorder: SPEC.border, cardAccent: SPEC.indigo,
    thBg: SPEC.indigo, thColor: '#ffffff', thBorder: 'none',
    moneyAccent: SPEC.indigo, footerBg: SPEC.slate, wordmark: SPEC.indigo,
    pill: { bg: SPEC.amberBg, fg: SPEC.amberFg, border: 'rgba(217,119,6,0.35)' },
    desc: 'Flagship statutory layout: dark header with logo box & diagonal slashes, dual Billed-To / Issuer cards, indigo line-items header, Subtotal / Tax / TOTAL summary, and the Bank & Wire settlement tray with UPI QR and signature.',
    badges: ['B2B GST', 'LUT / Export', 'SEZ'],
  },
  retail: {
    id: 'retail',
    name: 'Crimson Creative', tag: 'Quotation - A4', accent: '#e5252a', kind: 'quotation',
    headerVariant: 'creative', quoteHeaderVariant: 'creative',
    cardBg: '#ffffff', cardBorder: '#e5e7eb', cardAccent: '#e5252a',
    thBg: '#e5252a', thColor: '#ffffff', thBorder: 'none',
    moneyAccent: '#e5252a', footerBg: '#ffffff', wordmark: '#e5252a',
    footerBorder: '#e5e7eb',
    pill: { bg: 'rgba(229,37,42,0.10)', fg: '#e5252a', border: 'rgba(229,37,42,0.30)' },
    desc: 'High-contrast Crimson & Black creative quotation: dynamic angled header with red slashes, signature badge coordinates, bold red line-items header, red settlement ribbon, and corporate seal.',
    badges: ['Creative A4', 'Quotation', 'Brand Identity'],
  },
  fintech: {
    id: 'fintech',
    name: 'Settlement Fintech', tag: 'Banking - A4', accent: SPEC.slate, kind: 'invoice',
    headerVariant: 'rail', quoteHeaderVariant: 'rail',
    cardBg: '#f1f5f9', cardBorder: '#dbe3ec', cardAccent: SPEC.indigo,
    thBg: SPEC.slate, thColor: '#ffffff', thBorder: 'none',
    moneyAccent: SPEC.indigo, footerBg: SPEC.slate, wordmark: SPEC.indigo,
    railAccent: SPEC.indigo,
    pill: { bg: 'rgba(77,51,182,0.08)', fg: SPEC.indigo, border: 'rgba(77,51,182,0.25)' },
    desc: 'Data-dense banking template: a vertical accent rail, slate top band, monospace-forward Bank & Wire block, and a verified corporate signature for settlement-heavy issuers (NEFT / RTGS / UPI).',
    badges: ['NEFT/RTGS', 'UPI VPA', 'Seal'],
  },
};

// Gallery ships two templates (Settlement Fintech removed from the picker; its sheet code
// stays as a legacy fallback for documents that still reference it).
const TEMPLATE_META = [TMPL_VIS.classic, TMPL_VIS.retail];

// Shared fallback: any template renders both an invoice AND a quotation;
// each uses its own visual system for the kind it was designed for, and a
// neutral fallback otherwise. This guarantees no undefined-visual crash.
const VIS_FALLBACK = {
  name: 'Default', accent: SPEC.indigo, kind: 'invoice',
  headerVariant: 'dark', quoteHeaderVariant: 'dark',
  cardBg: SPEC.surface, cardBorder: SPEC.border, cardAccent: SPEC.indigo,
  thBg: SPEC.indigo, thColor: '#ffffff', thBorder: 'none',
  moneyAccent: SPEC.indigo, footerBg: SPEC.slate, wordmark: SPEC.indigo,
  pill: { bg: SPEC.amberBg, fg: SPEC.amberFg, border: 'rgba(217,119,6,0.35)' },
};
// ---- Template colour override (per template, saved in localStorage "tessly:templateColors") ----
const TPL_BASE_COLOR = { classic: '#4d33b6', retail: '#e5252a', fintech: '#4d33b6' };
const TPL_PRESETS = ['#4d33b6', '#2563eb', '#0891b2', '#059669', '#d97706', '#e5252a', '#db2777', '#0f172a'];
const readTplColors = () => {
  try {
    const srv = typeof window !== 'undefined' && window.__tlPreferences && window.__tlPreferences.templateColors;
    if (srv && typeof srv === 'object' && Object.keys(srv).length) return srv;
    return JSON.parse(localStorage.getItem('tessly:templateColors') || '{}') || {};
  } catch (e) { return {}; }
};
const writeTplColor = (id, hex) => {
  try {
    const all = { ...readTplColors() };
    if (hex) all[id] = hex; else delete all[id];
    localStorage.setItem('tessly:templateColors', JSON.stringify(all));
    if (typeof window !== 'undefined' && window.__tlSavePreferences) {
      window.__tlSavePreferences({ templateColors: all });
    }
  } catch (e) {}
};
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
let TPL_ACTIVE = { from: null, to: null, fromRgb: null, toRgb: null };
// Select which template's palette the next render uses (base colour -> chosen colour).
function setTplPalette(templateId, override) {
  const base = TPL_BASE_COLOR[templateId];
  const ov = override === undefined ? readTplColors()[templateId] : override;
  if (base && ov && hexRgb(ov) && ov.toLowerCase() !== base.toLowerCase()) TPL_ACTIVE = { from: base.toLowerCase(), to: ov, fromRgb: hexRgb(base), toRgb: hexRgb(ov) };
  else TPL_ACTIVE = { from: null, to: null, fromRgb: null, toRgb: null };
}
// tc('#4d33b6') -> the chosen colour when that base colour is being overridden
const tc = (hex) => (TPL_ACTIVE.from && String(hex).toLowerCase() === TPL_ACTIVE.from ? TPL_ACTIVE.to : hex);
// tca(77, 51, 182, 0.08) -> rgba() in the chosen colour when overriding
const tca = (r, g, b, a) => {
  const m = TPL_ACTIVE.fromRgb;
  const c = m && m[0] === r && m[1] === g && m[2] === b ? TPL_ACTIVE.toRgb : [r, g, b];
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
};

function resolveVis(templateId, kind) {
  setTplPalette(templateId);
  const base0 = TEMPLATE_META.find((t) => t.id === templateId) || VIS_FALLBACK;
  const base = {
    ...base0,
    accent: tc(base0.accent), cardAccent: tc(base0.cardAccent), moneyAccent: tc(base0.moneyAccent), wordmark: tc(base0.wordmark),
    thBg: tc(base0.thBg), railAccent: base0.railAccent ? tc(base0.railAccent) : base0.railAccent,
    pill: base0.pill && TPL_ACTIVE.from ? { bg: TPL_ACTIVE.toRgb ? 'rgba(' + TPL_ACTIVE.toRgb.join(',') + ',0.10)' : base0.pill.bg, fg: TPL_ACTIVE.to, border: 'rgba(' + TPL_ACTIVE.toRgb.join(',') + ',0.30)' } : base0.pill
  };
  const headerVariant = kind === 'quotation' ? base.quoteHeaderVariant : base.headerVariant;
  const thBg = base.thBg;
  const thColor = base.thColor;
  const thBorder = base.thBorder;
  const footerBg = base.footerBg;
  const footerBorder = base.footerBorder;
  const accent = base.accent;
  const railAccent = base.railAccent;
  const wordmark = base.wordmark;
  const pill = base.pill;
  return {
    name: base.name, tag: base.tag, desc: base.desc, badges: base.badges,
    accent, headerVariant, cardBg: base.cardBg, cardBorder: base.cardBorder, cardAccent: base.cardAccent,
    thBg, thColor, thBorder, moneyAccent: base.moneyAccent, footerBg, footerBorder, wordmark,
    pill, railAccent
  };
}

// --- Deterministic UPI QR (17x17 + 3 finders) ---
function SpecQr({ vpa, accent }) {
  let seed = 0;
  for (const ch of String(vpa || '—')) seed = (seed * 31 + ch.charCodeAt(0)) & 0xffff;
  const size = 17, cells = [];
  let s = ((seed || 7) * 2654435761) & 0x7fffffff;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const inFinder = (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
    if (!inFinder && s % 2 === 1) cells.push([r, c]);
  }
  const finder = (ox, oy) => jsxs('g', { children: [
    jsx('rect', { x: ox, y: oy, width: 7, height: 7, fill: accent || SPEC.slate }),
    jsx('rect', { x: ox + 1, y: oy + 1, width: 5, height: 5, fill: '#ffffff' }),
    jsx('rect', { x: ox + 2, y: oy + 2, width: 3, height: 3, fill: accent || SPEC.indigo }),
  ] }, ox + ',' + oy);
  return jsxs('svg', {
    viewBox: `0 0 ${size} ${size}`, width: '92', height: '92', style: { display: 'block', shapeRendering: 'crispEdges' }, 'data-spec-qr': 'true',
    children: [
      jsx('rect', { x: 0, y: 0, width: size, height: size, fill: '#ffffff' }),
      cells.map(([r, c], i) => jsx('rect', { x: c, y: r, width: 1, height: 1, fill: accent || SPEC.slate }, i)),
      finder(0, 0), finder(size - 7, 0), finder(0, size - 7),
    ]
  });
}

// ---- Inline editing on the template (used by the full-page invoice editor) ----
// The editor publishes its state on window.__tlInvEdit while it is mounted; templates call <Ed/> for
// every editable value. Outside the editor <Ed/> simply returns the value (view / print unaffected).
function Ed({ field, index, value, type, placeholder, style }) {
  const ed = typeof window !== 'undefined' ? window.__tlInvEdit : null;
  if (!ed) return value;
  const isItem = index != null;
  const cur = isItem ? (ed.items[index] || {})[field] : ed.values[field];
  return jsx('input', {
    className: 'tl-ed' + (type === 'number' ? ' tl-ed--num' : ''),
    type: type || 'text',
    value: cur == null ? '' : cur,
    placeholder: placeholder || '',
    min: type === 'number' ? 0 : undefined,
    step: type === 'number' ? 'any' : undefined,
    style: style || {},
    onChange: (e) => (isItem ? ed.setItem(index, field, e.target.value) : ed.setValue(field, e.target.value))
  });
}
function EdRemove({ index }) {
  const ed = typeof window !== 'undefined' ? window.__tlInvEdit : null;
  if (!ed || (ed.items || []).length < 2) return null;
  return jsx('button', { type: 'button', className: 'tl-ed__del', title: 'Remove this line', 'aria-label': 'Remove this line', onClick: () => ed.removeItem(index), children: '\u00d7' });
}

// --- Logo block (monogram + wordmark) ---
function SpecLogo({ vis, small }) {
  // Logo comes from Settings > Invoice Sender (company logo); neutral placeholder when none is set.
  const logo = (typeof window !== 'undefined' && window.__tlLogo) || '';
  const dark = vis.headerVariant === 'dark';
  return jsx('div', {
    style: dark
      ? { display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#ffffff', padding: '6px 12px', borderRadius: '8px', boxShadow: '0 4px 14px rgba(0,0,0,0.25)', minWidth: '96px', height: '54px' }
      : { display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 10px', minWidth: '96px', height: '48px', border: '1px dashed #cbd5e1', borderRadius: '8px' },
    'data-spec-logo': 'true',
    children: logo
      ? jsx('img', { src: logo, alt: 'Company logo', style: { height: '42px', width: 'auto', maxWidth: '180px', objectFit: 'contain', display: 'block' } })
      : jsx('span', { style: { fontSize: '11px', fontWeight: '700', letterSpacing: '0.12em', color: '#94a3b8' }, children: 'YOUR LOGO' })
  });
}

// --- Header (three variants) ---
function SpecHeader({ vis, kind, meta, pillLabel }) {
  const isInv = kind === 'invoice';
  const word = isInv ? 'INVOICE' : 'QUOTATION';
  const dateLabel = isInv ? 'Invoice Date:' : 'Issue Date:';
  const dueLabel = isInv ? 'Due Date:' : 'Valid Until:';

  const resolvedPill = pillLabel === undefined ? (isInv ? 'COMMERCIAL INVOICE (LUT)' : 'COMMERCIAL QUOTATION (LUT)') : pillLabel;

  // RIGHT SIDE (shared across variants)
  const right = jsxs('div', { style: { textAlign: 'right' }, children: [
    jsx('div', { style: { fontSize: '32px', fontWeight: '900', color: vis.headerVariant === 'dark' ? tc('#4d33b6') : vis.wordmark, letterSpacing: '-0.01em', lineHeight: 1 }, children: word }),
    resolvedPill ? jsx('div', {
      style: {
        display: 'inline-block',
        marginTop: '6px',
        padding: '4px 14px',
        borderRadius: '999px',
        background: vis.headerVariant === 'dark' ? '#fef3c7' : vis.pill.bg,
        color: vis.headerVariant === 'dark' ? '#b45309' : vis.pill.fg,
        fontSize: '10.5px',
        fontWeight: '800',
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        border: '1px solid ' + (vis.headerVariant === 'dark' ? 'rgba(217,119,6,0.35)' : vis.pill.border)
      },
      'data-spec-pill': 'true',
      children: resolvedPill
    }) : null,
    jsxs('div', { style: { marginTop: '8px', fontSize: '11.5px', lineHeight: 1.55, color: '#64748b' }, children: [
      meta.number ? jsxs('div', { children: [isInv ? 'Invoice Number: ' : 'Quotation No: ', jsx('b', { style: { color: '#0f172a', fontWeight: '800' }, children: (isInv && !meta.number.startsWith('#') ? '#' + meta.number : meta.number) })] }) : null,
      meta.date ? jsxs('div', { children: [dateLabel + ' ', jsx('b', { style: { color: '#0f172a', fontWeight: '700' }, children: meta.date })] }) : null,
      meta.due ? jsxs('div', { children: [dueLabel + ' ', jsx('b', { style: { color: '#0f172a', fontWeight: '700' }, children: jsx(Ed, { field: 'dueDate', value: meta.due, type: 'date' }) })] }) : null
    ] })
  ] });

  if (vis.headerVariant === 'dark') {
    return jsxs('div', { style: { position: 'relative', background: '#ffffff', minHeight: '130px', overflow: 'hidden' }, 'data-spec-header': 'dark', children: [
      jsx('svg', { width: '100%', height: '130', viewBox: '0 0 794 130', preserveAspectRatio: 'none', style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '130px', zIndex: 1 }, children: [
        jsx('polygon', { points: '0,0 435,0 345,130 0,130', fill: '#0b1120' }),
        jsx('polygon', { points: '435,0 460,0 370,130 345,130', fill: '#00d2ff' }),
        jsx('polygon', { points: '460,0 498,0 408,130 370,130', fill: tc('#4d33b6') })
      ] }),
      jsxs('div', { style: { position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: '130px', padding: '0 40px' }, children: [
        jsx(SpecLogo, { vis }), right
      ] })
    ] });
  }

  if (vis.headerVariant === 'light') {
    return jsxs('div', { style: { position: 'relative', background: '#ffffff', minHeight: '120px', borderTop: '6px solid ' + vis.accent, overflow: 'hidden', boxSizing: 'border-box' }, 'data-spec-header': 'light', children: [
      jsx('div', { style: { position: 'absolute', right: 0, top: 6, width: '120px', height: '114px', background: 'linear-gradient(135deg, rgba(6,182,212,0.10), rgba(6,182,212,0.02))' } }),
      jsxs('div', { style: { position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: '120px', padding: '0 40px' }, children: [
        jsx(SpecLogo, { vis }), right
      ] })
    ] });
  }

  // rail variant
  return jsxs('div', { style: { position: 'relative', background: '#ffffff', minHeight: '120px', overflow: 'hidden', borderLeft: '10px solid ' + (vis.railAccent || SPEC.indigo), boxSizing: 'border-box' }, 'data-spec-header': 'rail', children: [
    jsx('div', { style: { position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: 'linear-gradient(90deg, ' + (vis.railAccent || SPEC.indigo) + ' 0 30%, ' + SPEC.cyan + ' 70%, transparent)' } }),
    jsxs('div', { style: { position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: '120px', padding: '0 40px' }, children: [
      jsx(SpecLogo, { vis }), right
    ] })
  ] });
}

// --- Dual coordinate cards (variant-aware) ---
function SpecCoordCard({ vis, badge, title, rows, right }) {
  const accentColor = right ? '#0f172a' : tc('#4d33b6');
  const badgeBg = right ? '#f1f5f9' : '#eef2ff';
  const badgeColor = right ? '#0f172a' : tc('#4d33b6');
  return jsxs('div', {
    style: {
      background: '#ffffff',
      border: '1px solid #e2e8f0',
      borderRadius: '10px',
      padding: '16px 20px',
      borderLeft: '5px solid ' + accentColor,
      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      position: 'relative'
    },
    'data-spec-card': right ? 'issuer' : 'buyer',
    children: [
      jsx('div', {
        style: { display: 'inline-block', fontSize: '10px', fontWeight: '800', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '3px 10px', borderRadius: '6px', background: badgeBg, color: badgeColor },
        children: badge
      }),
      jsx('div', {
        style: { fontSize: '18px', fontWeight: '800', color: '#0f172a', letterSpacing: '-0.01em', margin: '8px 0 2px', lineHeight: 1.2, wordBreak: 'break-word' },
        children: title
      }),
      jsx('div', { style: { height: '1px', background: '#e2e8f0', margin: '8px 0 10px' } }),
      jsxs('table', { style: { width: '100%', borderCollapse: 'collapse' }, children: rows.map((r, i) => jsxs('tr', { key: i, children: [
        jsx('td', { style: { width: '75px', fontSize: '12px', fontWeight: '500', color: '#64748b', verticalAlign: 'top', padding: '3px 0' }, children: r.label }),
        jsx('td', { style: { width: '12px', color: '#64748b', fontSize: '12px', padding: '3px 0', textAlign: 'center', verticalAlign: 'top' }, children: ':' }),
        jsx('td', { style: { fontSize: '12.5px', padding: '3px 0', lineHeight: 1.4, verticalAlign: 'top', fontWeight: r.strong ? '700' : '500', fontStyle: r.muted ? 'italic' : 'normal', color: r.muted ? '#94a3b8' : '#0f172a' }, children: r.value })
      ] }, i)) })
    ]
  });
}

// An invoice with no GST (bill of supply / export LUT / exempt) hides tax and HSN details.
const specNoTax = (inv) => !inv || ['N/A', 'Non-GST', 'Export LUT'].includes(inv.gstCategory) || ['Exempted', 'Export LUT'].includes(inv.gstType);

// --- Line items table (variant-aware header) ---
function SpecItemsTable({ vis, items, descLabel, rateLabel, noTax }) {
  const th = (width, align) => ({
    background: vis.thBg,
    color: vis.thColor,
    fontSize: '11px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    padding: '12px 14px',
    width,
    textAlign: align,
    borderRight: '1px solid rgba(255,255,255,0.18)'
  });
  const td = (align, extra) => Object.assign({
    padding: '12px 14px',
    fontSize: '12.5px',
    borderBottom: '1px solid #e2e8f0',
    borderRight: '1px solid #e2e8f0',
    color: '#0f172a'
  }, { textAlign: align }, extra || {});

  return jsxs('table', {
    style: { width: '100%', borderCollapse: 'separate', borderSpacing: '0', border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' },
    'data-spec-items': 'true',
    children: [
      jsx('thead', { children: jsxs('tr', { children: [
        jsx('th', { style: th('50px', 'center'), children: 'NO.' }),
        jsx('th', { style: th('auto', 'center'), children: descLabel || 'PRODUCT DESCRIPTION' }),
        jsx('th', { style: th('120px', 'right'), children: rateLabel || 'PRICE (\u20b9)' }),
        jsx('th', { style: th('65px', 'center'), children: 'QTY' }),
        noTax ? null : jsx('th', { style: th('95px', 'center'), children: 'HSN/SAC' }),
        jsx('th', { style: Object.assign(th('130px', 'right'), { borderRight: 'none' }), children: 'TOTAL (\u20b9)' })
      ] }) }),
      jsx('tbody', { children: (items || []).map((it, idx) => jsxs('tr', { key: idx, children: [
        jsxs('td', { style: td('center', { fontWeight: '600', color: '#334155' }), children: [String(idx + 1).padStart(2, '0'), jsx(EdRemove, { index: idx })] }),
        jsx('td', { style: td('center', { color: '#0f172a', fontWeight: '500' }), children: jsx(Ed, { field: 'description', index: idx, value: it.description || it.item || '-', placeholder: 'Item description' }) }),
        jsx('td', { style: td('right', { fontWeight: '700', color: '#0f172a' }), children: jsx(Ed, { field: 'price', index: idx, type: 'number', value: specMoney(it.price != null ? it.price : it.rate), placeholder: '0' }) }),
        jsx('td', { style: td('center', { color: '#0f172a' }), children: jsx(Ed, { field: 'qty', index: idx, type: 'number', value: it.qty || 1, placeholder: '1' }) }),
        noTax ? null : jsx('td', { style: td('center', { color: '#64748b' }), children: jsx(Ed, { field: 'hsn', index: idx, value: it.hsn || '', placeholder: 'HSN' }) }),
        jsx('td', { style: td('right', { fontWeight: '700', color: '#0f172a', borderRight: 'none' }), children: specMoney(it.total != null ? it.total : it.amount || (it.price || it.rate || 0) * (it.qty || 1)) })
      ] }, idx)) })
    ]
  });
}

// --- Summary (variant-aware accent) ---
function SpecSummary({ vis, invoice }) {
  const taxStatus = (invoice.gstCategory === 'Export LUT' || invoice.gstCategory === 'Non-GST' || !invoice.gstAmount)
    ? specMoney(0) + ' (Non-GST / Tax-Exempt)'
    : specMoney(invoice.gstAmount);
  const row = (label, val, primary) => jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#0f172a', gap: '16px' }, children: [
    jsx('span', { style: { color: '#64748b', fontWeight: '500' }, children: label }),
    jsx('span', { style: { fontWeight: primary ? '700' : '500', color: '#0f172a' }, children: val })
  ] });
  return jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', padding: '22px 40px 0' }, children: jsxs('div', {
    style: { width: '360px', display: 'flex', flexDirection: 'column', gap: '8px' }, 'data-spec-summary': 'true',
    children: [
      row('Subtotal:', specMoney(invoice.subtotal), true),
      ...(Number(invoice.discountAmount) > 0 ? [row(invoice.discountType === 'percent' ? `Discount (${invoice.discountValue}%):` : 'Discount:', '− ' + specMoney(invoice.discountAmount), false)] : []),
      ...(specNoTax(invoice) ? [] : [row(invoice.gstType === 'CGST+SGST' ? 'CGST + SGST:' : 'IGST:', specMoney(invoice.gstAmount || 0), false)]),
      jsx('div', { style: { height: '1.5px', background: '#cbd5e1', margin: '4px 0 2px' } }),
      jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '4px 0' }, children: [
        jsx('span', { style: { fontSize: '15px', fontWeight: '800', color: tc('#4d33b6'), letterSpacing: '0.02em' }, children: 'TOTAL AMOUNT:' }),
        jsx('span', { style: { color: tc('#4d33b6'), fontSize: '22px', fontWeight: '900' }, children: specMoney(invoice.totalAmount) })
      ] }),
      ...(Number(invoice.advanceAmount) > 0 ? [row(`Advance Paid${invoice.advanceDate ? ` (${invoice.advanceDate})` : ''}:`, '− ' + specMoney(invoice.advanceAmount), false)] : []),
      ...(Number(invoice.paidAmount) - Number(invoice.advanceAmount || 0) > 0.009 ? [row('Payments Received:', '− ' + specMoney(Number(invoice.paidAmount) - Number(invoice.advanceAmount || 0)), false)] : []),
      ...(Number(invoice.paidAmount) > 0 ? [row('Balance Due:', specMoney(Math.max(0, Number(invoice.totalAmount || 0) - Number(invoice.paidAmount || 0))), true)] : []),
      jsx('div', { style: { height: '3px', background: tc('#4d33b6'), marginTop: '2px' } })
    ]
  }) });
}

// --- Settlement row (Bank & Wire + QR + signature), variant-aware ---
function SpecSettlementRow({ vis, doc }) {
  const bank = doc.bankDetails || {};
  const mono = vis.headerVariant === 'rail';
  const qrSource = bank.qrCode || (doc && doc.bankDetails && doc.bankDetails.qrCode);
  const upiId = bank.upiId || (doc && doc.bankDetails && doc.bankDetails.upiId);
  const sigSource = doc.signatorySeal || (doc && doc.signature);
  const bankRows = [
    ['Bank Name', bank.bankName || '—', mono, false, true],
    ['Account Name', bank.accountName || '—', false, false, true],
    ['Account Type', bank.accountType ? (bank.accountType === 'Current' ? 'Current Account' : bank.accountType === 'Savings' ? 'Savings Account' : bank.accountType) : '—', false, false, true],
    ['Account No', bank.accountNumber || '—', true, true, true],
    ['IFSC / RTGS', bank.ifsc || '—', true, true, true, tc('#4d33b6')],
    ['Branch', bank.branch || '—', false, false, true],
    ['UPI ID', bank.upiId || '—', true, true, true, tc('#4d33b6')],
    ['Branch Address', bank.branchAddress || '—', false, false, false]
  ];
  const rows = bankRows.map((r, i) =>
    jsxs('tr', { key: i, children: [
      jsx('td', { style: { width: '110px', fontSize: '12px', color: '#64748b', padding: '3px 0', fontWeight: '500', verticalAlign: 'top' }, children: r[0] }),
      jsx('td', { style: { width: '14px', textAlign: 'center', color: '#64748b', fontSize: '12px', padding: '3px 0', verticalAlign: 'top' }, children: ':' }),
      jsx('td', { style: { fontSize: '12.5px', color: r[5] || '#0f172a', padding: '3px 0', lineHeight: 1.35, verticalAlign: 'top', fontWeight: r[4] ? '700' : '500', fontFamily: r[3] ? 'monospace' : 'inherit' }, children: r[1] })
    ] })
  );
  return jsxs('div', { style: { display: 'grid', gridTemplateColumns: '1.8fr 1fr 1.3fr', gap: '20px', padding: '24px 40px 18px', alignItems: 'center' }, 'data-spec-settlement': 'true', children: [
    // Left: Bank details
    jsxs('div', { children: [
      jsx('div', { style: { fontSize: '13px', fontWeight: '800', color: tc('#4d33b6'), letterSpacing: '0.04em', textTransform: 'uppercase', borderLeft: '3.5px solid ' + tc('#4d33b6'), paddingLeft: '8px', marginBottom: '10px' }, children: 'BANK & WIRE REMITTANCE DETAILS' }),
      jsxs('table', { style: { width: '100%', borderCollapse: 'collapse' }, children: [jsx('tbody', { children: rows })] })
    ] }),
    // Middle: QR Code card
    jsxs('div', {
      style: { background: '#ffffff', border: '1.5px solid #e0e7ff', borderRadius: '12px', padding: '12px 14px 10px', textAlign: 'center', boxShadow: '0 4px 14px ' + tca(77,51,182,0.06), width: 'fit-content', margin: '0 auto' },
      children: [
        jsx('div', { style: { width: '104px', height: '104px', margin: '0 auto', display: 'grid', placeItems: 'center' }, children: [
          qrSource
            ? jsx('img', { src: qrSource, alt: 'UPI QR', style: { width: '104px', height: '104px', display: 'block', borderRadius: '6px', objectFit: 'contain' }, 'data-spec-qr': 'true' })
            : (upiId && upiId !== '—')
              ? jsx(SpecQr, { vpa: upiId, accent: tc('#4d33b6') })
              : jsxs('div', {
                  style: { width: '104px', height: '104px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1.5px dashed #cbd5e1', borderRadius: '8px', background: '#f8fafc', color: '#94a3b8', gap: '4px' },
                  'data-spec-qr': 'true',
                  children: [
                    jsx('svg', { width: '28', height: '28', viewBox: '0 0 24 24', fill: 'none', stroke: '#94a3b8', strokeWidth: '1.75', strokeLinecap: 'round', strokeLinejoin: 'round', children: [
                      jsx('rect', { x: '3', y: '3', width: '7', height: '7' }),
                      jsx('rect', { x: '14', y: '3', width: '7', height: '7' }),
                      jsx('rect', { x: '3', y: '14', width: '7', height: '7' }),
                      jsx('rect', { x: '14', y: '14', width: '3', height: '3' }),
                      jsx('rect', { x: '18', y: '18', width: '3', height: '3' })
                    ] }),
                    jsx('span', { style: { fontSize: '10px', fontWeight: '700', letterSpacing: '0.08em' }, children: 'QR CODE' })
                  ]
                })
        ] }),
        jsxs('div', { style: { fontSize: '10.5px', fontWeight: '800', color: (qrSource || (upiId && upiId !== '—')) ? tc('#4d33b6') : '#94a3b8', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: '6px' }, children: [
          jsx('span', { style: { fontSize: '12px' }, children: '\ud83d\udcf1 ' }), 'SCAN TO PAY'
        ] })
      ]
    }),
    // Right: Signature
    jsxs('div', { style: { textAlign: 'center' }, children: [
      jsx('div', { style: { fontSize: '12px', fontWeight: '700', color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase' }, children: 'FOR ' + String((doc && doc.companyName) || 'COMPANY').toUpperCase() }),
      sigSource
        ? jsx('img', { src: sigSource, alt: 'Authorised Signature', style: { height: '46px', width: 'auto', maxWidth: '160px', margin: '4px auto', display: 'block', objectFit: 'contain' }, 'data-spec-signature': 'true' })
        : jsx('div', {
            style: { height: '46px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '4px auto' },
            'data-spec-signature': 'true',
            children: doc.signatoryName && doc.signatoryName !== '—'
              ? jsx('span', { style: { fontStyle: 'italic', fontFamily: 'serif', fontSize: '18px', color: '#334155' }, children: doc.signatoryName })
              : jsx('span', { style: { border: '1px dashed #cbd5e1', borderRadius: '4px', padding: '3px 12px', fontSize: '10px', fontWeight: '700', letterSpacing: '0.08em', color: '#94a3b8', textTransform: 'uppercase' }, children: 'SIGNATURE' })
          }),
      jsx('div', { style: { height: '1.5px', background: '#0f172a', width: '160px', margin: '4px auto 6px' } }),
      jsx('div', { style: { fontSize: '14px', fontWeight: '800', color: '#0f172a' }, children: doc.signatoryName || '—' }),
      jsx('div', { style: { fontSize: '11px', fontWeight: '700', color: tc('#4d33b6'), marginTop: '2px', whiteSpace: 'nowrap' }, children: doc.signatoryDesignation || 'Authorised Signatory' })
    ] })
  ] });
}

// --- Footer (variant-aware) ---
function SpecFooter({ vis, doc }) {
  const dark = vis.footerBg !== '#ffffff';
  const icon = (type) => {
    const s = { width: 13, height: 13, viewBox: '0 0 24 24', stroke: '#ffffff', strokeWidth: 2, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
    let path = null;
    if (type === 'phone') path = jsx('path', { d: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z' });
    else if (type === 'mail') path = jsxs(Fragment, { children: [jsx('rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }), jsx('path', { d: 'm22 7-10 6L2 7' })] });
    else path = jsxs(Fragment, { children: [jsx('path', { d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z' }), jsx('circle', { cx: 12, cy: 10, r: 3 })] });
    return jsx('span', { style: { background: tc('#4d33b6'), width: '22px', height: '22px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }, children: jsx('svg', Object.assign({ key: type }, s, { children: path })) });
  };
  const contacts = [
    ['phone', doc.issuerPhone || '—'],
    ['mail', doc.issuerEmail || '—'],
    ['pin', doc.companyAddress || '—']
  ];
  const renderContact = (c) => jsxs('span', {
    style: { display: 'inline-flex', alignItems: 'center', gap: '8px', color: dark ? '#e2e8f0' : SPEC.slate2, fontSize: '11.5px', fontWeight: '500', lineHeight: 1.35 },
    children: [dark ? icon(c[0]) : null, jsx('span', { style: { color: dark ? '#ffffff' : SPEC.slate2 }, children: c[1] })]
  });
  return jsxs('div', {
    style: {
      background: dark ? '#0b1120' : '#ffffff',
      borderTop: vis.footerBorder ? '1px solid ' + vis.footerBorder : 'none',
      marginTop: 'auto',
      padding: '13px 36px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '20px'
    },
    'data-spec-footer': 'true',
    children: [
      jsxs('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0, flex: '1 1 auto' },
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 20px' },
            children: [renderContact(contacts[0]), renderContact(contacts[1])]
          }),
          jsxs('div', {
            style: { display: 'flex', alignItems: 'center' },
            children: [renderContact(contacts[2])]
          })
        ]
      }),
      jsx('div', {
        style: {
          flex: 'none',
          whiteSpace: 'nowrap',
          paddingLeft: '20px',
          borderLeft: dark ? '1px solid rgba(255,255,255,0.18)' : '1px solid #cbd5e1',
          color: dark ? '#ffffff' : SPEC.text,
          fontSize: '13px',
          fontWeight: '800',
          letterSpacing: '0.01em'
        },
        children: 'Thank You For Your Business'
      })
    ]
  });
}

// ---------------------------------------------------------------------------
// TEMPLATE 2: CRIMSON CREATIVE (BOLD BLACK & RED GEOMETRIC QUOTATION FORMAT)
// ---------------------------------------------------------------------------
function RetailInvoiceSheet({ invoice, template, kind }) {
  setTplPalette('retail');
  const isInv = kind === "invoice";
  const docNum = isInv
    ? (invoice.invoiceNumber || "")
    : (invoice.propagationNumber || invoice.quotationNumber || "");
  const dateStr = invoice.issueDate || invoice.date || "";
  const dueStr = isInv
    ? (invoice.dueDate || "")
    : (invoice.validUntil || "");

  const rawItems = (invoice.items && invoice.items.length) ? invoice.items : [
    { description: "Item description", price: 0, qty: 1, total: 0 }
  ];

  const subtotal = invoice.subtotal != null ? invoice.subtotal : rawItems.reduce((s, it) => s + (it.total || (it.price || 0) * (it.qty || 1)), 0);
  const total = invoice.totalAmount != null ? invoice.totalAmount : (invoice.total != null ? invoice.total : subtotal);
  const clientName = invoice.clientName || "";
  const bank = invoice.bankDetails || {};
  const clientPan = specPan(invoice.buyerGstin, invoice.buyerPan);
  const sellerPan = specPan(invoice.companyGst, invoice.companyPan);

  // Signature Black Badge + Red Underline
  const SectionBadge = (label) => jsxs("div", {
    style: { display: "inline-flex", flexDirection: "column", alignItems: "flex-start", marginBottom: "8px" },
    children: [
      jsx("div", {
        style: {
          background: "#111113",
          color: "#ffffff",
          padding: "4px 14px",
          borderRadius: "3px",
          fontSize: "11px",
          fontWeight: "800",
          letterSpacing: "0.06em",
          textTransform: "uppercase"
        },
        children: label
      }),
      jsx("div", {
        style: {
          height: "3px",
          background: tc("#e5252a"),
          marginTop: "2px",
          width: "100%",
          borderRadius: "1.5px"
        }
      })
    ]
  });

  return jsxs("div", {
    className: "spec-sheet crimson-sheet",
    "data-spec-sheet": kind || "quotation",
    "data-template": "retail",
    style: {
      background: "#ffffff",
      color: "#111113",
      width: "100%",
      maxWidth: "794px",
      minHeight: "1050px",
      margin: "0 auto",
      position: "relative",
      display: "flex",
      flexDirection: "column",
      boxSizing: "border-box",
      overflow: "hidden",
      fontFamily: "\x27Urbanist\x27, ui-sans-serif, system-ui, -apple-system, sans-serif"
    },
    children: [
      // 1. Asymmetric Black & Red Geometric Header
      jsxs("div", {
        "data-spec-header": "creative",
        style: {
          position: "relative",
          background: "#ffffff",
          minHeight: "140px",
          overflow: "hidden",
          boxSizing: "border-box"
        },
        children: [
          // SVG Polygons
          jsx("svg", {
            viewBox: "0 0 794 140",
            width: "100%",
            height: "140",
            preserveAspectRatio: "none",
            style: { position: "absolute", left: 0, top: 0, width: "100%", height: "140px", zIndex: 1 },
            children: [
              jsx("polygon", { points: "0,0 355,0 260,140 0,140", fill: "#111113" }),
              jsx("polygon", { points: "340,0 375,0 295,140 260,140", fill: tca(229,37,42,0.45) }),
              jsx("polygon", { points: "365,0 400,0 325,140 290,140", fill: tc("#e5252a") })
            ]
          }),
          // Header Content
          jsxs("div", {
            style: {
              position: "relative",
              zIndex: 2,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              height: "140px",
              padding: "0 44px"
            },
            children: [
              // Left: Logo & Company Name
              jsxs("div", {
                style: { display: "flex", alignItems: "center", gap: "14px", maxWidth: "270px" },
                children: [
                  jsx("svg", {
                    width: "44",
                    height: "44",
                    viewBox: "0 0 48 48",
                    children: [
                      jsx("path", { d: "M6 38 L24 8 L32 22 L24 22 L18 32 L38 32 L42 38 Z", fill: tc("#e5252a") }),
                      jsx("path", { d: "M24 16 L38 38 L30 38 L24 28 L18 38 L12 38 Z", fill: "#ffffff" }),
                      jsx("circle", { cx: 24, cy: 12, r: 2.5, fill: "#ffffff" })
                    ]
                  }),
                  jsxs("div", {
                    style: { textAlign: "left" },
                    children: [
                      jsx("div", {
                        style: { fontSize: "20px", fontWeight: "900", color: "#ffffff", letterSpacing: "0.04em", lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
                        children: invoice.companyName || "Company name"
                      }),
                      jsx("div", {
                        style: { fontSize: "8.5px", fontWeight: "800", color: tc("#e5252a"), letterSpacing: "0.14em", textTransform: "uppercase", marginTop: "3px" },
                        children: invoice.companyTagline || ""
                      })
                    ]
                  })
                ]
              }),
              // Right: Document Title & ID
              jsxs("div", {
                style: { textAlign: "right" },
                children: [
                  jsx("div", {
                    style: { fontSize: isInv ? "26px" : "22px", fontWeight: "900", color: tc("#e5252a"), letterSpacing: "-0.01em", lineHeight: 1.1, textTransform: "uppercase" },
                    children: isInv ? "INVOICE" : "COMMERCIAL QUOTATION"
                  }),
                  docNum ? jsxs("div", {
                    style: { fontSize: "12px", fontWeight: "800", color: "#111113", marginTop: "6px", letterSpacing: "0.02em" },
                    children: [
                      isInv ? "ID NO : " : "REF NO : ",
                      jsx("span", { style: { color: tc("#e5252a") }, children: docNum })
                    ]
                  }) : null,
                  (dateStr || dueStr) ? jsxs("div", {
                    style: { fontSize: "11px", color: "#6b7280", marginTop: "4px", lineHeight: 1.4 },
                    children: [
                      dateStr ? jsxs("span", { children: ["Date : ", jsx("b", { style: { color: "#111113" }, children: dateStr })] }) : null,
                      (dateStr && dueStr) ? jsx("span", { style: { margin: "0 6px" }, children: "·" }) : null,
                      dueStr ? jsxs("span", { children: [isInv ? "Due : " : "Valid : ", jsx("b", { style: { color: "#111113" }, children: jsx(Ed, { field: "dueDate", value: dueStr, type: "date" }) })] }) : null
                    ]
                  }) : null
                ]
              })
            ]
          })
        ]
      }),

      // 2. Coordinates: Invoice To & Invoice From (Perfect Dual Column Alignment)
      jsxs("div", {
        style: {
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "36px",
          padding: "26px 44px 12px",
          alignItems: "start"
        },
        children: [
          // Left: Invoice To
          jsxs("div", {
            style: { textAlign: "left" },
            "data-spec-card": "buyer",
            children: [
              SectionBadge(isInv ? "INVOICE TO :" : "QUOTE TO :"),
              jsx("div", {
                style: { fontSize: "16px", fontWeight: "800", color: "#111113", margin: "6px 0 8px", lineHeight: 1.2 },
                children: jsx(Ed, { field: "clientName", value: clientName, placeholder: "Client / buyer name" })
              }),
              jsxs("table", {
                style: { width: "100%", borderCollapse: "collapse" },
                children: [
                  ...(invoice.clientOffice ? [{ label: "Office", value: invoice.clientOffice }] : []),
                  { label: "Phone", value: invoice.clientPhone || "—" },
                  { label: "Email", value: invoice.clientEmail || "—" },
                  { label: "Address", value: (invoice.clientAddress || invoice.buyerAddress) || "—" },
                  ...(isInv && specNoTax(invoice) ? [] : [
                    { label: "GST", value: invoice.buyerGstin || "—" },
                    { label: "PAN", value: clientPan || "—" }
                  ])
                ].map((r, i) => jsxs("tr", { key: i, children: [
                  jsx("td", { style: { width: "70px", fontSize: "12px", fontWeight: "600", color: "#64748b", padding: "2.5px 0", verticalAlign: "top" }, children: r.label }),
                  jsx("td", { style: { width: "14px", color: "#64748b", fontSize: "12px", padding: "2.5px 0", textAlign: "center", verticalAlign: "top" }, children: ":" }),
                  jsx("td", { style: { fontSize: "12px", color: "#111113", padding: "2.5px 0", verticalAlign: "top", fontWeight: r.value === "—" ? "400" : "600", fontStyle: r.value === "—" ? "italic" : "normal" }, children: r.value })
                ]}))
              })
            ]
          }),

          // Right: Invoice From
          jsxs("div", {
            style: { textAlign: "left" },
            "data-spec-card": "issuer",
            children: [
              SectionBadge(isInv ? "INVOICE FROM :" : "QUOTE FROM :"),
              jsx("div", {
                style: { fontSize: "16px", fontWeight: "800", color: "#111113", margin: "6px 0 8px", lineHeight: 1.2 },
                children: invoice.companyName || "Company name"
              }),
              jsxs("table", {
                style: { width: "100%", borderCollapse: "collapse" },
                children: [
                  { label: "Office", value: invoice.issuerOffice || "—" },
                  { label: "Phone", value: invoice.issuerPhone || "—" },
                  { label: "Email", value: invoice.issuerEmail || "—" },
                  { label: "Address", value: invoice.companyAddress || "—" },
                  ...(isInv && specNoTax(invoice) ? [] : [
                    { label: "GST", value: invoice.companyGst || "—" },
                    { label: "PAN", value: sellerPan || invoice.companyPan || "—" }
                  ])
                ].map((r, i) => jsxs("tr", { key: i, children: [
                  jsx("td", { style: { width: "70px", fontSize: "12px", fontWeight: "600", color: "#64748b", padding: "2.5px 0", verticalAlign: "top" }, children: r.label }),
                  jsx("td", { style: { width: "14px", color: "#64748b", fontSize: "12px", padding: "2.5px 0", textAlign: "center", verticalAlign: "top" }, children: ":" }),
                  jsx("td", { style: { fontSize: "12px", color: "#111113", padding: "2.5px 0", verticalAlign: "top", fontWeight: r.value === "—" ? "400" : "600", fontStyle: r.value === "—" ? "italic" : "normal" }, children: r.value })
                ]}))
              })
            ]
          })
        ]
      }),

      // 3. Line Items Table with Solid Crimson Red Header & Flawless Column Alignments
      jsx("div", {
        style: { padding: "16px 44px 0" },
        children: jsxs("table", {
          style: {
            width: "100%",
            tableLayout: "fixed",
            borderCollapse: "collapse",
            border: "1px solid #e5e7eb"
          },
          "data-spec-items": "true",
          children: [
            jsx("thead", {
              children: jsxs("tr", {
                style: { background: tc("#e5252a") },
                children: [
                  jsx("th", {
                    style: {
                      background: tc("#e5252a"),
                      color: "#ffffff",
                      fontSize: "11px",
                      fontWeight: "800",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      padding: "12px 8px",
                      textAlign: "center",
                      width: "8%",
                      border: "1px solid rgba(255,255,255,0.35)"
                    },
                    children: "S NO"
                  }),
                  jsx("th", {
                    style: {
                      background: tc("#e5252a"),
                      color: "#ffffff",
                      fontSize: "11px",
                      fontWeight: "800",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      padding: "12px 16px",
                      textAlign: "center",
                      width: "44%",
                      border: "1px solid rgba(255,255,255,0.35)"
                    },
                    children: "DESCRIPTION"
                  }),
                  jsx("th", {
                    style: {
                      background: tc("#e5252a"),
                      color: "#ffffff",
                      fontSize: "11px",
                      fontWeight: "800",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      padding: "12px 12px",
                      textAlign: "right",
                      width: "18%",
                      border: "1px solid rgba(255,255,255,0.35)"
                    },
                    children: "PRICE"
                  }),
                  jsx("th", {
                    style: {
                      background: tc("#e5252a"),
                      color: "#ffffff",
                      fontSize: "11px",
                      fontWeight: "800",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      padding: "12px 8px",
                      textAlign: "center",
                      width: "10%",
                      border: "1px solid rgba(255,255,255,0.35)"
                    },
                    children: "QTY"
                  }),
                  jsx("th", {
                    style: {
                      background: tc("#e5252a"),
                      color: "#ffffff",
                      fontSize: "11px",
                      fontWeight: "800",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      padding: "12px 16px",
                      textAlign: "right",
                      width: "20%",
                      border: "1px solid rgba(255,255,255,0.35)"
                    },
                    children: "TOTAL"
                  })
                ]
              })
            }),
            jsx("tbody", {
              children: rawItems.map((it, idx) =>
                jsxs("tr", {
                  key: idx,
                  style: { borderBottom: "1px solid #e5e7eb" },
                  children: [
                    jsx("td", {
                      style: { padding: "13px 8px", fontSize: "12.5px", fontWeight: "700", color: "#475569", textAlign: "center", border: "1px solid #e5e7eb", fontVariantNumeric: "tabular-nums" },
                      children: [String(idx + 1).padStart(2, "0"), jsx(EdRemove, { index: idx })]
                    }),
                    jsx("td", {
                      style: {
                        padding: "13px 16px",
                        fontSize: "12.5px",
                        fontWeight: "600",
                        color: "#111113",
                        textAlign: "center",
                        border: "1px solid #e5e7eb"
                      },
                      children: jsx(Ed, { field: "description", index: idx, value: it.description || it.item || "", placeholder: "Item description" })
                    }),
                    jsx("td", {
                      style: {
                        padding: "13px 12px",
                        fontSize: "12.5px",
                        fontWeight: "700",
                        color: "#111113",
                        textAlign: "right",
                        border: "1px solid #e5e7eb",
                        fontVariantNumeric: "tabular-nums"
                      },
                      children: jsx(Ed, { field: "price", index: idx, type: "number", value: specMoney(it.price != null ? it.price : it.rate), placeholder: "0" })
                    }),
                    jsx("td", {
                      style: {
                        padding: "13px 8px",
                        fontSize: "12.5px",
                        fontWeight: "600",
                        color: "#4b5563",
                        textAlign: "center",
                        border: "1px solid #e5e7eb",
                        fontVariantNumeric: "tabular-nums"
                      },
                      children: jsx(Ed, { field: "qty", index: idx, type: "number", value: it.qty || 1, placeholder: "1" })
                    }),
                    jsx("td", {
                      style: {
                        padding: "13px 16px",
                        fontSize: "12.5px",
                        fontWeight: "800",
                        color: "#111113",
                        textAlign: "right",
                        border: "1px solid #e5e7eb",
                        fontVariantNumeric: "tabular-nums"
                      },
                      children: specMoney(it.total != null ? it.total : it.amount || (it.price || it.rate || 0) * (it.qty || 1))
                    })
                  ]
                }, idx)
              )
            })
          ]
        })
      }),

      // 4. Summary & Settlement Tray (Crisp Column Alignment)
      jsxs("div", {
        style: {
          display: "grid",
          gridTemplateColumns: "1fr 280px",
          gap: "40px",
          padding: "24px 44px 16px",
          alignItems: "start"
        },
        "data-spec-settlement": "true",
        children: [
          // Left: Bank & Wire Remittance Details + QR Code
          jsxs("div", {
            style: { display: "flex", flexDirection: "column", gap: "14px" },
            children: [
              jsxs("div", {
                children: [
                  SectionBadge("BANK & WIRE REMITTANCE DETAILS :"),
                  jsxs("div", {
                    style: { display: "grid", gridTemplateColumns: "1fr auto", gap: "16px", alignItems: "start", marginTop: "4px" },
                    children: [
                      jsxs("table", {
                        style: { width: "100%", borderCollapse: "collapse" },
                        children: [
                          ['Bank Name', bank.bankName || '—'],
                          ['Account Name', bank.accountName || '—'],
                          ['Account Type', bank.accountType ? (bank.accountType === 'Current' ? 'Current Account' : bank.accountType === 'Savings' ? 'Savings Account' : bank.accountType) : '—'],
                          ['Account No', bank.accountNumber || '—'],
                          ['IFSC / RTGS', bank.ifsc || '—'],
                          ['Branch', bank.branch || '—'],
                          ['UPI ID', bank.upiId || '—'],
                          ['Branch Address', bank.branchAddress || '—']
                        ].map((r, i) => jsxs("tr", { key: i, children: [
                          jsx("td", { style: { width: "115px", fontSize: "11.5px", fontWeight: "600", color: "#6b7280", padding: "2.5px 0", verticalAlign: "top" }, children: r[0] }),
                          jsx("td", { style: { width: "14px", color: "#6b7280", fontSize: "11.5px", padding: "2.5px 0", textAlign: "center", verticalAlign: "top" }, children: ":" }),
                          jsx("td", { style: { fontSize: "11.5px", color: (r[0] === 'IFSC / RTGS' || r[0] === 'UPI ID') ? tc("#e5252a") : "#111113", padding: "2.5px 0", verticalAlign: "top", fontWeight: r[1] === "—" ? "400" : "700", fontFamily: (r[0] === 'Account No' || r[0] === 'IFSC / RTGS' || r[0] === 'UPI ID') ? "monospace" : "inherit" }, children: r[1] })
                        ] }))
                      }),
                      // QR Box
                      jsxs("div", {
                        style: { background: "#ffffff", border: "1.5px solid #fecdd3", borderRadius: "8px", padding: "8px 10px 6px", textAlign: "center", width: "fit-content" },
                        children: [
                          jsx("div", { style: { width: "76px", height: "76px", margin: "0 auto", display: "grid", placeItems: "center" }, children: [
                            bank.qrCode
                              ? jsx("img", { src: bank.qrCode, alt: "UPI QR", style: { width: "76px", height: "76px", display: "block", borderRadius: "4px", objectFit: "contain" }, "data-spec-qr": "true" })
                              : (bank.upiId && bank.upiId !== "—")
                                ? jsx(SpecQr, { vpa: bank.upiId, accent: tc("#e5252a") })
                                : jsxs("div", {
                                    style: { width: "76px", height: "76px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", border: "1.5px dashed #cbd5e1", borderRadius: "6px", background: "#f8fafc", color: "#94a3b8", gap: "2px" },
                                    "data-spec-qr": "true",
                                    children: [
                                      jsx("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "#94a3b8", strokeWidth: "1.75", strokeLinecap: "round", strokeLinejoin: "round", children: [
                                        jsx("rect", { x: "3", y: "3", width: "7", height: "7" }),
                                        jsx("rect", { x: "14", y: "3", width: "7", height: "7" }),
                                        jsx("rect", { x: "3", y: "14", width: "7", height: "7" }),
                                        jsx("rect", { x: "14", y: "14", width: "3", height: "3" }),
                                        jsx("rect", { x: "18", y: "18", width: "3", height: "3" })
                                      ] }),
                                      jsx("span", { style: { fontSize: "7.5px", fontWeight: "700", letterSpacing: "0.06em" }, children: "QR CODE" })
                                    ]
                                  })
                          ] }),
                          jsx("div", { style: { fontSize: "8px", fontWeight: "800", fontFamily: "monospace", color: (bank.qrCode || (bank.upiId && bank.upiId !== "—")) ? tc("#e5252a") : "#94a3b8", marginTop: "3px" }, children: "SCAN TO PAY" })
                        ]
                      })
                    ]
                  })
                ]
              }),
              // Thanks note
              jsxs("div", {
                style: { marginTop: "2px" },
                children: [
                  jsx("div", {
                    style: { fontSize: "12px", fontWeight: "800", fontStyle: "italic", color: "#111113", marginBottom: "2px" },
                    children: "Thanks for your business"
                  }),
                  jsx("div", {
                    style: { fontSize: "10px", color: "#6b7280", lineHeight: 1.4, maxWidth: "380px" },
                    children: "We value your business and look forward to continuing our partnership. All services rendered adhere to standard quality benchmarks."
                  })
                ]
              })
            ]
          }),

          // Right: Subtotal, Tax, TOTAL ribbon, Signature (100% Flush Alignment)
          jsxs("div", {
            style: { display: "flex", flexDirection: "column", gap: "6px" },
            "data-spec-summary": "true",
            children: [
              // Subtotal
              jsxs("div", {
                style: { display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "#4b5563", padding: "4px 16px" },
                children: [
                  jsx("span", { children: "Subtotal :" }),
                  jsx("b", { style: { color: "#111113", fontVariantNumeric: "tabular-nums" }, children: specMoney(subtotal) })
                ]
              }),
              Number(invoice.discountAmount) > 0 ? jsxs("div", {
                style: { display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "#14806f", padding: "4px 16px" },
                children: [
                  jsx("span", { children: invoice.discountType === "percent" ? `Discount (${invoice.discountValue}%) :` : "Discount :" }),
                  jsx("b", { style: { fontVariantNumeric: "tabular-nums" }, children: "− " + specMoney(invoice.discountAmount) })
                ]
              }) : null,
              // Tax (only when the invoice carries GST)
              specNoTax(invoice) ? null : jsxs("div", {
                style: { display: "flex", justifyContent: "space-between", fontSize: "12.5px", color: "#4b5563", padding: "4px 16px" },
                children: [
                  jsx("span", { children: invoice.gstType === "CGST+SGST" ? "CGST + SGST :" : "IGST :" }),
                  jsx("span", { style: { fontVariantNumeric: "tabular-nums" }, children: specMoney(invoice.gstAmount || 0) })
                ]
              }),
              // Crimson Total Ribbon (Flush Alignment with Table Total Column)
              jsxs("div", {
                style: {
                  background: tc("#e5252a"),
                  color: "#ffffff",
                  padding: "10px 16px",
                  borderRadius: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  margin: "8px 0 18px",
                  boxSizing: "border-box"
                },
                children: [
                  jsx("span", { style: { fontSize: "13px", fontWeight: "900", letterSpacing: "0.08em" }, children: "TOTAL" }),
                  jsx("span", { style: { fontSize: "19px", fontWeight: "900", letterSpacing: "-0.01em", fontVariantNumeric: "tabular-nums" }, children: specMoney(total) })
                ]
              }),
              // Signature Block (Centered under Signature Line, Flush on Right Axis)
              jsxs("div", {
                style: {
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  width: "160px",
                  marginLeft: "auto",
                  marginRight: "16px",
                  marginTop: "6px"
                },
                children: [
                  (invoice.signatorySeal || invoice.signature)
                    ? jsx("img", {
                        src: invoice.signatorySeal || invoice.signature,
                        alt: "Authorised Signature",
                        style: { height: "36px", width: "auto", display: "block", marginBottom: "2px", objectFit: "contain" },
                        "data-spec-signature": "true"
                      })
                    : jsx("div", {
                        style: { height: "36px", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "2px" },
                        "data-spec-signature": "true",
                        children: invoice.signatoryName && invoice.signatoryName !== '—'
                          ? jsx("span", { style: { fontStyle: "italic", fontFamily: "serif", fontSize: "16px", color: "#111113" }, children: invoice.signatoryName })
                          : jsx("span", { style: { border: "1px dashed #cbd5e1", borderRadius: "4px", padding: "2px 8px", fontSize: "9px", fontWeight: "700", color: "#9ca3af", letterSpacing: "0.08em", textTransform: "uppercase" }, children: "SIGNATURE" })
                      }),
                  jsx("div", {
                    style: { height: "1.5px", background: "#111113", width: "100%", marginBottom: "4px" }
                  }),
                  jsx("div", {
                    style: { fontSize: "10px", fontWeight: "800", color: "#6b7280", letterSpacing: "0.12em", textTransform: "uppercase" },
                    children: "SIGNATURE"
                  }),
                  jsx("div", {
                    style: { fontSize: "12px", fontWeight: "800", color: "#111113", marginTop: "2px" },
                    children: invoice.signatoryName || "—"
                  })
                ]
              })
            ]
          })
        ]
      }),

      // 5. Bottom Geometric Framing (Black polygon + Red slash)
      jsxs("div", {
        "data-spec-footer": "true",
        style: {
          position: "relative",
          marginTop: "auto",
          background: "#ffffff",
          overflow: "hidden"
        },
        children: [
          jsx("svg", {
            viewBox: "0 0 794 44",
            width: "100%",
            height: "44",
            preserveAspectRatio: "none",
            style: { display: "block" },
            children: [
              jsx("rect", { x: 0, y: 38, width: 794, height: 6, fill: tc("#e5252a") }),
              jsx("polygon", { points: "660,44 794,0 794,44", fill: "#111113" }),
              jsx("polygon", { points: "630,44 660,44 794,0 764,0", fill: tc("#e5252a") })
            ]
          })
        ]
      })
    ]
  });
}

function FintechInvoiceSheet({ invoice, template, kind }) {
  setTplPalette('fintech');
  const isInv = kind === 'invoice';
  const docNum = isInv ? (invoice.invoiceNumber || '') : (invoice.propagationNumber || invoice.quotationNumber || '');
  const dateStr = invoice.issueDate || '';
  const dueStr = isInv ? (invoice.dueDate || '') : (invoice.validUntil || '');
  const items = invoice.items || [];
  const subtotal = invoice.subtotal || invoice.total || 0;
  const total = invoice.totalAmount || invoice.total || 0;
  const clientName = invoice.clientName || '';
  const bank = invoice.bankDetails || {};

  return jsxs('div', {
    className: 'spec-sheet fintech-sheet',
    'data-spec-sheet': kind || 'invoice',
    'data-template': 'fintech',
    style: { background: '#ffffff', color: '#1e293b', borderLeft: '10px solid #1e293b', minHeight: '1050px', display: 'flex', flexDirection: 'column' },
    children: [
      // 1. Institutional Executive Header with rail accent (meets test: [data-spec-header="rail"])
      jsxs('div', {
        'data-spec-header': 'rail',
        style: { position: 'relative', background: '#ffffff', minHeight: '120px', overflow: 'hidden', padding: '20px 40px', boxSizing: 'border-box', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
        children: [
          jsx('div', { style: { position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: 'linear-gradient(90deg, #1e293b 0 35%, ' + tc('#4d33b6') + ' 70%, #06b6d4)' } }),
          // Left: Corporate Treasury entity
          jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' }, children: [
            jsx('div', { style: { width: '46px', height: '46px', borderRadius: '10px', background: '#0f172a', display: 'grid', placeItems: 'center', boxShadow: '0 4px 12px rgba(15,23,42,0.25)' }, children: [
              jsx('svg', { width: '24', height: '24', viewBox: '0 0 24 24', fill: 'none', stroke: '#ffffff', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round', children: [
                jsx('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10' }),
                jsx('path', { d: 'm9 12 2 2 4-4' })
              ] })
            ] }),
            jsxs('div', { children: [
              jsx('div', { style: { fontSize: '18px', fontWeight: '900', color: '#0f172a', letterSpacing: '-0.02em', lineHeight: 1.1 }, children: String((invoice && invoice.companyName) || 'Company name').toUpperCase() }),
              jsx('div', { style: { fontSize: '9.5px', fontWeight: '700', color: '#475569', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: '2px' }, children: 'Institutional Wire, Interbank Settlement & Trade Finance' }),
              (isInv && specNoTax(invoice)) ? null : jsx('div', { style: { fontSize: '10px', fontFamily: 'monospace', color: '#64748b', marginTop: '2px' }, children: (invoice && invoice.companyGst) ? 'GSTIN: ' + invoice.companyGst : '' })
            ] })
          ] }),
          // Right: Settlement dossier & clearance badge
          jsxs('div', { style: { textAlign: 'right' }, children: [
            jsx('div', { style: { fontSize: '22px', fontWeight: '900', color: '#0f172a', letterSpacing: '-0.02em', lineHeight: 1 }, children: isInv ? 'SETTLEMENT MEMORANDUM' : 'COMMERCIAL QUOTATION' }),
            jsx('div', {
              style: { display: 'inline-block', marginTop: '4px', padding: '3px 10px', borderRadius: '4px', background: tca(77,51,182,0.08), color: tc('#4d33b6'), border: '1px solid ' + tca(77,51,182,0.25), fontSize: '9.5px', fontWeight: '800', fontFamily: 'monospace', letterSpacing: '0.06em', textTransform: 'uppercase' },
              'data-spec-pill': 'true',
              children: isInv ? '🔒 VERIFIED SETTLEMENT · RTGS/NEFT' : 'COMMERCIAL QUOTATION'
            }),
            jsxs('div', { style: { marginTop: '5px', fontSize: '10.5px', fontFamily: 'monospace', lineHeight: 1.45, color: '#475569' }, children: [
              docNum ? jsxs('div', { children: ['Voucher: ', jsx('b', { style: { color: '#0f172a' }, children: (isInv && !docNum.startsWith('#') ? '#' + docNum : docNum) })] }) : null,
              dateStr ? jsxs('div', { children: ['Value Date: ', jsx('b', { style: { color: '#0f172a' }, children: dateStr })] }) : null,
              dueStr ? jsxs('div', { children: ['Due Date: ', jsx('b', { style: { color: '#0f172a' }, children: dueStr })] }) : null
            ] })
          ] })
        ]
      }),

      // 2. 3-Column Banking Coordinates Docket (Debtor, Beneficiary, Mandate)
      jsxs('div', {
        style: { margin: '14px 40px 0', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' },
        children: [
          // Debtor
          jsxs('div', { style: { background: '#f8fafc', border: '1px solid #dbe3ec', borderRadius: '8px', padding: '12px 14px' }, 'data-spec-card': 'buyer', children: [
            jsx('div', { style: { fontSize: '9px', fontWeight: '800', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '4px', background: '#e2e8f0', color: '#334155', display: 'inline-block', marginBottom: '6px' }, children: 'DEBTOR (CLIENT ENTITY)' }),
            jsx('div', { style: { fontSize: '14px', fontWeight: '800', color: '#0f172a', marginBottom: '4px' }, children: jsx(Ed, { field: 'clientName', value: clientName, placeholder: 'Client / buyer name' }) }),
            jsxs('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'monospace', color: '#475569', lineHeight: 1.4 }, children: [
              ...(invoice.clientOffice ? [['Office', invoice.clientOffice]] : []),
              ['Phone', invoice.clientPhone || '—'],
              ['Email', invoice.clientEmail || '—'],
              ['Address', invoice.buyerAddress || invoice.clientAddress || '—'],
              ...(isInv && specNoTax(invoice) ? [] : [
                ['GST', invoice.buyerGstin || '—'],
                ['PAN', specPan(invoice.buyerGstin, invoice.buyerPan) || '—']
              ])
            ].map(([lbl, val], i) => jsxs('tr', { key: i, children: [
              jsx('td', { style: { width: '58px', color: '#64748b', padding: '1.5px 0' }, children: lbl }),
              jsx('td', { style: { width: '10px', textAlign: 'center', color: '#64748b', padding: '1.5px 0' }, children: ':' }),
              jsx('td', { style: { color: '#0f172a', padding: '1.5px 0', fontWeight: val === '—' ? '400' : '600' }, children: val })
            ] })) })
          ] }),
          // Beneficiary
          jsxs('div', { style: { background: '#f8fafc', border: '1px solid #dbe3ec', borderRadius: '8px', padding: '12px 14px' }, 'data-spec-card': 'issuer', children: [
            jsx('div', { style: { fontSize: '9px', fontWeight: '800', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '4px', background: 'rgba(77,51,182,0.12)', color: tc('#4d33b6'), display: 'inline-block', marginBottom: '6px' }, children: 'BENEFICIARY (ISSUER)' }),
            jsx('div', { style: { fontSize: '14px', fontWeight: '800', color: '#0f172a', marginBottom: '4px' }, children: invoice.companyName || 'Company name' }),
            jsxs('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '11px', fontFamily: 'monospace', color: '#475569', lineHeight: 1.4 }, children: [
              ['Office', invoice.issuerOffice || '—'],
              ['Phone', invoice.issuerPhone || '—'],
              ['Email', invoice.issuerEmail || '—'],
              ['Address', invoice.companyAddress || '—'],
              ...(isInv && specNoTax(invoice) ? [] : [
                ['GST', invoice.companyGst || '—'],
                ['PAN', specPan(invoice.companyGst, invoice.companyPan) || invoice.companyPan || '—']
              ])
            ].map(([lbl, val], i) => jsxs('tr', { key: i, children: [
              jsx('td', { style: { width: '58px', color: '#64748b', padding: '1.5px 0' }, children: lbl }),
              jsx('td', { style: { width: '10px', textAlign: 'center', color: '#64748b', padding: '1.5px 0' }, children: ':' }),
              jsx('td', { style: { color: '#0f172a', padding: '1.5px 0', fontWeight: val === '—' ? '400' : '600' }, children: val })
            ] })) })
          ] }),
          // Clearing Mandate
          jsxs('div', { style: { background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '12px 14px' }, children: [
            jsx('div', { style: { fontSize: '9px', fontWeight: '800', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '4px', background: '#0f172a', color: '#ffffff', display: 'inline-block', marginBottom: '6px' }, children: 'CLEARING MANDATE' }),
            jsx('div', { style: { fontSize: '12.5px', fontWeight: '700', color: '#0f172a', marginBottom: '4px' }, children: 'Interbank RTGS / NEFT / UPI' }),
            jsxs('div', { style: { fontSize: '11px', color: '#475569', lineHeight: 1.45, fontFamily: 'monospace' }, children: [
              jsxs('div', { children: ['Regime: ', jsx('b', { children: (isInv && specNoTax(invoice)) ? 'Bill of Supply (Non-GST)' : (invoice.gstType || invoice.gstCategory || '—') })] }),
              (isInv && specNoTax(invoice)) ? null : jsxs('div', { children: ['State Code: ', jsx('b', { children: invoice.companyGst ? String(invoice.companyGst).slice(0, 2) : '—' })] }),
              jsxs('div', { children: ['Status: ', jsx('span', { style: { color: '#059669', fontWeight: '700' }, children: invoice.status || '—' })] })
            ] })
          ] })
        ]
      }),

      // 3. High-Density Institutional Table (meets test: fTh = rgb(15, 23, 42))
      jsx('div', {
        style: { padding: '16px 40px 0' },
        children: jsxs('table', {
          style: { width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' },
          'data-spec-items': 'true',
          children: [
            jsx('thead', { children: jsxs('tr', { children: [
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', width: '50px', textAlign: 'center' }, children: 'LINE' }),
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', textAlign: 'center' }, children: 'FINANCIAL SCOPE & DELIVERABLE SPECIFICATION' }),
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', width: '90px', textAlign: 'center' }, children: 'HSN/SAC' }),
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', width: '110px', textAlign: 'right' }, children: 'BASE RATE' }),
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', width: '50px', textAlign: 'center' }, children: 'QTY' }),
              jsx('th', { style: { background: '#0f172a', color: '#ffffff', padding: '10px 12px', fontSize: '10.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: 'monospace', width: '130px', textAlign: 'right' }, children: 'SETTLEMENT TOTAL' })
            ] }) }),
            jsx('tbody', { children: items.map((it, idx) => jsxs('tr', { key: idx, style: { borderBottom: '1px solid #e2e8f0', background: '#ffffff' }, children: [
              jsx('td', { style: { textAlign: 'center', padding: '10px 12px', fontSize: '11.5px', fontFamily: 'monospace', color: '#64748b' }, children: [`[0${idx + 1}]`, jsx(EdRemove, { index: idx })] }),
              jsx('td', { style: { textAlign: 'center', padding: '10px 12px', fontSize: '12px', color: '#0f172a', fontWeight: '600' }, children: jsx(Ed, { field: 'description', index: idx, value: it.description || it.item || '', placeholder: 'Item description' }) }),
              jsx('td', { style: { textAlign: 'center', padding: '10px 12px', fontSize: '11.5px', fontFamily: 'monospace', color: tc('#4d33b6'), fontWeight: '600' }, children: jsx(Ed, { field: 'hsn', index: idx, value: it.hsn || '', placeholder: 'HSN' }) }),
              jsx('td', { style: { textAlign: 'right', padding: '10px 12px', fontSize: '12px', fontFamily: 'monospace', color: '#0f172a' }, children: jsx(Ed, { field: 'price', index: idx, type: 'number', value: specMoney(it.price != null ? it.price : it.rate), placeholder: '0' }) }),
              jsx('td', { style: { textAlign: 'center', padding: '10px 12px', fontSize: '12px', fontFamily: 'monospace', color: '#0f172a' }, children: jsx(Ed, { field: 'qty', index: idx, type: 'number', value: it.qty || 1, placeholder: '1' }) }),
              jsx('td', { style: { textAlign: 'right', padding: '10px 12px', fontSize: '12px', fontFamily: 'monospace', fontWeight: '700', color: '#0f172a' }, children: specMoney(it.total != null ? it.total : it.amount || (it.price || it.rate || 0) * (it.qty || 1)) })
            ] }, idx)) })
          ]
        })
      }),

      // 4. Banking Clearing Mandate & Net Settlement
      jsxs('div', {
        style: { display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '20px', padding: '14px 40px 10px', alignItems: 'start' },
        'data-spec-settlement': 'true',
        children: [
          // Left: Interbank Routing & Treasury Matrix
          jsxs('div', {
            style: { background: '#f8fafc', border: '1px solid #dbe3ec', borderRadius: '8px', padding: '12px 16px' },
            children: [
              jsx('div', { style: { fontSize: '10.5px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.06em', borderLeft: '3px solid #0f172a', paddingLeft: '8px', marginBottom: '8px' }, children: '🏛️ INTERBANK SETTLEMENT & WIRE ROUTING' }),
              jsxs('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '14px', alignItems: 'center' }, children: [
                // QR
                jsxs('div', { style: { background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '6px', textAlign: 'center' }, children: [
                  (bank.qrCode)
                    ? jsx('img', { src: bank.qrCode, alt: 'UPI QR', style: { width: '76px', height: '76px', display: 'block', borderRadius: '4px', objectFit: 'contain' }, 'data-spec-qr': 'true' })
                    : (bank.upiId && bank.upiId !== '—')
                      ? jsx(SpecQr, { vpa: bank.upiId, accent: '#0f172a' })
                      : jsxs('div', {
                          style: { width: '76px', height: '76px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1.5px dashed #cbd5e1', borderRadius: '4px', background: '#f8fafc', color: '#94a3b8', gap: '2px' },
                          'data-spec-qr': 'true',
                          children: [
                            jsx('svg', { width: '22', height: '22', viewBox: '0 0 24 24', fill: 'none', stroke: '#94a3b8', strokeWidth: '1.75', strokeLinecap: 'round', strokeLinejoin: 'round', children: [
                              jsx('rect', { x: '3', y: '3', width: '7', height: '7' }),
                              jsx('rect', { x: '14', y: '3', width: '7', height: '7' }),
                              jsx('rect', { x: '3', y: '14', width: '7', height: '7' }),
                              jsx('rect', { x: '14', y: '14', width: '3', height: '3' }),
                              jsx('rect', { x: '18', y: '18', width: '3', height: '3' })
                            ] }),
                            jsx('span', { style: { fontSize: '8px', fontWeight: '700', letterSpacing: '0.06em' }, children: 'QR CODE' })
                          ]
                        }),
                  jsx('div', { style: { fontSize: '8.5px', fontWeight: '800', fontFamily: 'monospace', color: (bank.qrCode || (bank.upiId && bank.upiId !== '—')) ? '#0f172a' : '#94a3b8', marginTop: '3px' }, children: 'SCAN TO PAY' })
                ] }),
                // Bank fields table
                jsxs('div', { style: { fontSize: '11px', fontFamily: 'monospace', lineHeight: 1.45, color: '#334155' }, children: [
                  ['Bank Name', bank.bankName || '—'],
                  ['Account Name', bank.accountName || '—'],
                  ['Account Type', bank.accountType ? (bank.accountType === 'Current' ? 'Current Account' : bank.accountType === 'Savings' ? 'Savings Account' : bank.accountType) : '—'],
                  ['Account No', bank.accountNumber || '—'],
                  ['IFSC / RTGS', bank.ifsc || '—'],
                  ['Branch', bank.branch || '—'],
                  ['UPI ID', bank.upiId || '—'],
                  ['Branch Address', bank.branchAddress || '—']
                ].map(([lbl, val], i) => jsxs('div', { key: i, style: { display: 'flex', gap: '4px' }, children: [
                  jsx('span', { style: { width: '105px', color: '#64748b' }, children: lbl + ':' }),
                  jsx('b', { style: { color: (lbl === 'IFSC / RTGS' || lbl === 'UPI ID') ? tc('#4d33b6') : '#0f172a' }, children: val })
                ] })) })
              ] }),
              // Verified seal
              jsxs('div', { style: { marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px', background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '4px', padding: '5px 8px', fontSize: '9.5px', fontFamily: 'monospace', color: '#059669', fontWeight: '700' }, children: [
                jsx('span', { children: '★' }),
                jsx('span', { children: 'AUTHORIZED SETTLEMENT MANDATE' })
              ] })
            ]
          }),

          // Right: Reconciliation ledger & sign-off
          jsxs('div', {
            children: [
              jsxs('div', {
                style: { background: '#f8fafc', border: '1px solid #dbe3ec', borderRadius: '8px', padding: '12px 14px', marginBottom: '10px' },
                'data-spec-summary': 'true',
                children: [
                  jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontFamily: 'monospace', color: '#475569', marginBottom: '5px' }, children: [
                    jsx('span', { children: 'Base Scope Amount:' }),
                    jsx('b', { style: { color: '#0f172a' }, children: specMoney(subtotal) })
                  ] }),
                  jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontFamily: 'monospace', color: '#475569', marginBottom: '5px' }, children: [
                    jsx('span', { children: 'Statutory Taxes (LUT 0%):' }),
                    jsx('span', { children: '₹ 0.00' })
                  ] }),
                  jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontFamily: 'monospace', color: '#475569', marginBottom: '5px' }, children: [
                    jsx('span', { children: 'Prior Inward Settlement:' }),
                    jsx('span', { children: '₹ 0.00' })
                  ] }),
                  jsx('div', { style: { height: '1.5px', background: '#cbd5e1', margin: '6px 0 5px' } }),
                  jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '3px double #0f172a', paddingBottom: '3px' }, children: [
                    jsx('span', { style: { fontSize: '11.5px', fontWeight: '800', fontFamily: 'monospace', color: '#0f172a' }, children: 'NET SETTLEMENT DEMAND:' }),
                    jsx('span', { style: { fontSize: '17px', fontWeight: '900', fontFamily: 'monospace', color: '#0f172a' }, children: specMoney(total) })
                  ] })
                ]
              }),
              // Signatory
              jsxs('div', { style: { textAlign: 'center', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '6px 10px' }, children: [
                jsx('div', { style: { fontSize: '9.5px', fontWeight: '800', fontFamily: 'monospace', color: '#475569', textTransform: 'uppercase' }, children: 'FOR ' + String((invoice && invoice.companyName) || 'COMPANY').toUpperCase() }),
                (invoice.signatorySeal || invoice.signature)
                  ? jsx('img', { src: invoice.signatorySeal || invoice.signature, alt: 'Authorised Signature', style: { height: '34px', width: 'auto', margin: '2px auto', display: 'block', objectFit: 'contain' }, 'data-spec-signature': 'true' })
                  : jsx('div', {
                      style: { height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '2px auto' },
                      'data-spec-signature': 'true',
                      children: invoice.signatoryName && invoice.signatoryName !== '—'
                        ? jsx('span', { style: { fontStyle: 'italic', fontFamily: 'serif', fontSize: '15px', color: '#0f172a' }, children: invoice.signatoryName })
                        : jsx('span', { style: { border: '1px dashed #cbd5e1', borderRadius: '4px', padding: '2px 8px', fontSize: '9px', fontWeight: '700', letterSpacing: '0.08em', color: '#94a3b8', textTransform: 'uppercase' }, children: 'SIGNATURE' })
                    }),
                jsx('div', { style: { fontSize: '12px', fontWeight: '800', color: '#0f172a' }, children: invoice.signatoryName || '—' }),
                jsx('div', { style: { fontSize: '9.5px', fontWeight: '700', color: tc('#4d33b6'), fontFamily: 'monospace' }, children: invoice.signatoryDesignation || 'Authorised Signatory' })
              ] })
            ]
          })
        ]
      }),

      // 5. Slate Compliance Footer (meets test: fTh = rgb(15, 23, 42))
      jsxs('div', {
        'data-spec-footer': 'true',
        style: { background: '#0f172a', color: '#ffffff', padding: '12px 40px', marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', fontFamily: 'monospace' },
        children: [
          jsxs('div', { style: { display: 'flex', gap: '16px', color: '#cbd5e1' }, children: [
            jsx('span', { children: invoice.branch || '—' }),
            jsx('span', { children: '·' }),
            jsx('span', { children: 'Statutory E-Invoice Instrument' }),
            jsx('span', { children: '·' }),
            jsx('span', { children: '—' })
          ] }),
          jsx('span', { style: { fontWeight: '700', color: '#ffffff' }, children: 'Thank You For Your Business' })
        ]
      })
    ]
  });
}

// ---------------------------------------------------------------------------
// SHEETS — a distinct A4 design per selected template (template id)
// ---------------------------------------------------------------------------
// (uses specPan helper declared above)

// Invoice drawer document: renders the invoice in the EXACT template chosen as default on
// Document Templates (Classic / Crimson / Fintech), with issuer + bank details from Settings.
function InvoiceDocView({ invoice }) {
  const [settings, setSettings] = useState(null);
  const [tplSyncTick, setTplSyncTick] = useState(0);
  useLiveSync(() => setTplSyncTick((n) => n + 1), ['settings', 'settings-profiles', 'preferences']);
  useEffect(() => {
    let alive = true;
    (async () => { try { const r = await fetch('/api/settings'); const j = await r.json(); if (alive && j.data) setSettings(j.data); } catch (e) {} })();
    return () => { alive = false; };
  }, [tplSyncTick]);
  let templateId = 'classic';
  try {
    const saved = JSON.parse(localStorage.getItem('tessly:templateDefault') || 'null');
    if (saved && TEMPLATE_META.some((x) => x.id === saved.selected)) templateId = saved.selected;
  } catch (e) {}
  const s = (settings && settings.invoiceSender) || {};
  const b = (settings && settings.bankDetails) || {};
  if (typeof window !== 'undefined') window.__tlLogo = invoice.companyLogo || s.companyLogo || '';
  const merged = {
    ...invoice,
    companyName: invoice.companyName || s.companyName || '',
    companyAddress: invoice.companyAddress || s.companyAddress || '',
    companyGst: invoice.companyGst || s.companyGst || '',
    companyPan: invoice.companyPan || s.companyPan || '',
    issuerOffice: invoice.issuerOffice || invoice.companyContactPerson || s.signatoryDesignation || '',
    issuerPhone: invoice.issuerPhone || invoice.companyPhone || s.companyPhone || '',
    issuerEmail: invoice.issuerEmail || invoice.companyEmail || s.companyEmail || '',
    signatoryName: invoice.signatoryName || s.signatoryName || '',
    signatoryDesignation: invoice.signatoryDesignation || s.signatoryDesignation || '',
    bankDetails: { ...b, ...Object.fromEntries(Object.entries(invoice.bankDetails || {}).filter(([, v]) => String(v || '').trim())) }
  };
  return jsx('div', { id: 'printable-invoice-doc', children: jsx(SpecInvoiceSheet, { invoice: merged, template: templateId }) });
}

function SpecInvoiceSheet({ invoice, template }) {
  if (template === 'retail') {
    return jsx(RetailInvoiceSheet, { invoice, template: 'retail', kind: 'invoice' });
  }
  if (template === 'fintech') {
    return jsx(FintechInvoiceSheet, { invoice, template: 'fintech', kind: 'invoice' });
  }
  const vis = resolveVis('classic', 'invoice');
  const buyerPan = specPan(invoice.buyerGstin, invoice.buyerPan);
  const noTax = specNoTax(invoice);
  const pillLabel = invoice.gstCategory === 'Export LUT' ? 'COMMERCIAL INVOICE (LUT)' : invoice.gstCategory === 'B2B' ? 'TAX INVOICE (B2B)' : invoice.gstCategory === 'B2C' ? 'TAX INVOICE (B2C)' : '';
  return jsxs('div', {
    className: 'spec-sheet', 'data-spec-sheet': 'invoice', 'data-template': 'classic',
    children: [
      jsx(SpecHeader, { vis, kind: 'invoice', meta: { number: invoice.invoiceNumber || '', date: invoice.issueDate || '', due: invoice.dueDate || '' }, pillLabel }),
      jsxs('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '22px', padding: '26px 40px 6px' }, children: [
        jsx(SpecCoordCard, { vis, badge: 'INVOICE TO (BILLED TO)', title: jsx(Ed, { field: 'clientName', value: invoice.clientName, placeholder: 'Client / buyer name' }), rows: [
          ...(invoice.clientOffice ? [{ label: 'Office', value: invoice.clientOffice }] : []),
          { label: 'Phone', value: invoice.clientPhone || '—', muted: !invoice.clientPhone },
          { label: 'Email', value: invoice.clientEmail || '—', muted: !invoice.clientEmail },
          { label: 'Address', value: (invoice.buyerAddress || invoice.clientAddress) || '—', strong: !!(invoice.buyerAddress || invoice.clientAddress) },
          ...(noTax ? [] : [
            { label: 'GST', value: invoice.buyerGstin || '—', muted: !invoice.buyerGstin },
            { label: 'PAN', value: buyerPan || '—', muted: !buyerPan }
          ])
        ] }),
        jsx(SpecCoordCard, { vis, badge: 'INVOICE FROM (ISSUER)', title: invoice.companyName || 'Company name', right: true, rows: [
          { label: 'Office', value: invoice.issuerOffice || '—' },
          { label: 'Phone', value: invoice.issuerPhone || '—' },
          { label: 'Email', value: invoice.issuerEmail || '—' },
          { label: 'Address', value: invoice.companyAddress || '—', strong: !!invoice.companyAddress },
          ...(noTax ? [] : [
            { label: 'GST', value: invoice.companyGst || '—', strong: !!invoice.companyGst },
            { label: 'PAN', value: invoice.companyPan || '—', strong: !!invoice.companyPan }
          ])
        ] })
      ] }),
      jsx('div', { style: { padding: '18px 40px 0' }, children: jsx(SpecItemsTable, { vis, items: invoice.items, noTax }) }),
      jsx(SpecSummary, { vis, invoice }),
      jsx(SpecSettlementRow, { vis, doc: invoice }),
      jsx(SpecFooter, { vis, doc: invoice })
    ]
  });
}

function SpecQuotationSheet({ propagation, template }) {
  if (template === 'retail') {
    return jsx(RetailInvoiceSheet, { invoice: propagation, template: 'retail', kind: 'quotation' });
  }
  if (template === 'fintech') {
    return jsx(FintechInvoiceSheet, { invoice: propagation, template: 'fintech', kind: 'quotation' });
  }
  const vis = resolveVis('classic', 'quotation');
  const sellerPan = specPan(propagation.companyGst, propagation.companyPan);
  return jsxs('div', {
    className: 'spec-sheet', 'data-spec-sheet': 'quotation', 'data-template': 'classic',
    children: [
      jsx(SpecHeader, { vis, kind: 'quotation', meta: { number: propagation.propagationNumber || propagation.quotationNumber || '', date: propagation.issueDate || '', due: propagation.validUntil || '' }, pillLabel: 'COMMERCIAL QUOTATION' }),
      jsxs('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '22px', padding: '26px 40px 6px' }, children: [
        jsx(SpecCoordCard, { vis, badge: 'QUOTATION TO (BILLED TO)', title: propagation.clientName, rows: [
          ...(propagation.clientOffice ? [{ label: 'Office', value: propagation.clientOffice }] : []),
          { label: 'Phone', value: propagation.clientPhone || '—', muted: !propagation.clientPhone },
          { label: 'Email', value: propagation.clientEmail || '—', muted: !propagation.clientEmail },
          { label: 'Address', value: propagation.clientAddress || '—', muted: !propagation.clientAddress },
          { label: 'GST', value: propagation.buyerGstin || '—', muted: !propagation.buyerGstin },
          { label: 'PAN', value: propagation.buyerPan || '—', muted: !propagation.buyerPan }
        ] }),
        jsx(SpecCoordCard, { vis, badge: 'QUOTATION FROM (ISSUER)', title: propagation.companyName || 'Company name', right: true, rows: [
          { label: 'Office', value: propagation.issuerOffice || '—' },
          { label: 'Phone', value: propagation.issuerPhone || '—' },
          { label: 'Email', value: propagation.issuerEmail || '—' },
          { label: 'Address', value: propagation.companyAddress || '—', strong: !!propagation.companyAddress },
          { label: 'GST', value: propagation.companyGst || '—', strong: !!propagation.companyGst },
          { label: 'PAN', value: sellerPan || propagation.companyPan || '—', strong: !!(sellerPan || propagation.companyPan) }
        ] })
      ] }),
      jsx('div', { style: { padding: '18px 40px 0' }, children: jsx(SpecItemsTable, { vis, items: propagation.items, descLabel: 'DELIVERABLE DESCRIPTION', rateLabel: 'RATE (\u20b9)' }) }),
      jsx(SpecSummary, { vis, invoice: { subtotal: propagation.subtotal || propagation.total, gstAmount: 0, paidAmount: 0, totalAmount: propagation.total || propagation.subtotal, gstCategory: 'Non-GST' } }),
      jsx(SpecSettlementRow, { vis, doc: propagation }),
      jsx(SpecFooter, { vis, doc: propagation })
    ]
  });
}

// ---------------------------------------------------------------------------
// TemplateSelectionView (PRESENTATIONAL) — no own PageHeader (buttons live in
// the top FinancePage header). Receives kind/selected/saved + setters.
// ---------------------------------------------------------------------------
function TemplateSelectionView({ kind, selected, onToggleKind, onSelectTemplate, onSetDefault, saved, defaultTpl }) {
  const [colors, setColors] = useState(() => readTplColors());
  const defaultIds = (() => {
    const d = defaultTpl || {};
    const by = d.byKind || {};
    const ids = new Set(Object.values(by));
    if (d.selected && !Object.keys(by).length) ids.add(d.selected);
    return ids;
  })();
  const pickColor = (id, hex) => { writeTplColor(id, hex && hex.toLowerCase() !== TPL_BASE_COLOR[id].toLowerCase() ? hex : ''); setColors(readTplColors()); };
  const [liveSettings, setLiveSettings] = useState(null);
  const [tplPreviewTick, setTplPreviewTick] = useState(0);
  useLiveSync(() => setTplPreviewTick((n) => n + 1), ['settings', 'settings-profiles', 'preferences']);

  useEffect(() => {
    let alive = true;
    (async () => {
      try { const r = await fetch('/api/settings'); const j = await r.json(); if (alive && j.data) setLiveSettings(j.data); } catch (e) {}
    })();
    return () => { alive = false; };
  }, [tplPreviewTick]);

  // Live preview stays neutral: only issuer + bank details come from Settings.
  // No real invoice / quotation data is pulled in, so the preview never shows
  // a customer's names, numbers, dates or line items on the template page.
  const sndr = (liveSettings && liveSettings.invoiceSender) || {};
  const bnk = (liveSettings && liveSettings.bankDetails) || {};
  const issuer = {
    companyName: sndr.companyName || '', companyAddress: sndr.companyAddress || '', companyGst: sndr.companyGst || '', companyPan: sndr.companyPan || '',
    issuerOffice: sndr.signatoryDesignation || '', issuerPhone: sndr.companyPhone || '', issuerEmail: sndr.companyEmail || '',
    signatoryName: sndr.signatoryName || '', signatoryDesignation: sndr.signatoryDesignation || '',
    signatorySeal: sndr.signatorySeal || '',
    bankDetails: { ...bnk }
  };
  if (typeof window !== 'undefined') window.__tlLogo = sndr.companyLogo || '';
  const sampleInvoice = { ...SPEC_SAMPLE_INVOICE, ...issuer };
  const sampleQuotation = { ...SPEC_SAMPLE_QUOTATION, ...issuer };

  const active = TEMPLATE_META.find((t) => t.id === selected) || TEMPLATE_META[0];
  const previewSheet = kind === 'quotation'
    ? jsx(SpecQuotationSheet, { propagation: sampleQuotation, template: active.id })
    : jsx(SpecInvoiceSheet, { invoice: sampleInvoice, template: active.id });

  // Per-template swatch (visually distinct mini-previews)
  const swatch = (t) => {
    setTplPalette(t.id, colors[t.id] || '');
    const v = resolveVis(t.id, t.kind);
    setTplPalette(t.id, colors[t.id] || '');
    if (v.headerVariant === 'dark') return jsxs('svg', { viewBox: '0 0 794 130', width: '100%', height: '60', preserveAspectRatio: 'none', 'aria-hidden': 'true', children: [
      jsx('rect', { x: 0, y: 0, width: 794, height: 130, fill: '#ffffff' }),
      jsx('polygon', { points: '0,0 435,0 345,130 0,130', fill: '#0b1120' }),
      jsx('polygon', { points: '435,0 460,0 370,130 345,130', fill: '#00d2ff' }),
      jsx('polygon', { points: '460,0 498,0 408,130 370,130', fill: tc('#4d33b6') }),
      jsx('rect', { x: '34', y: '36', width: '150', height: '56', rx: '8', fill: '#ffffff' }),
      jsx('circle', { cx: 58, cy: 64, r: 14, fill: '#0b1120' }),
      jsx('rect', { x: '82', y: '56', width: '80', height: '10', rx: '2', fill: '#0b1120' }),
      jsx('text', { x: 700, y: 56, fill: tc('#4d33b6'), fontSize: 28, fontWeight: 900, textAnchor: 'end' }, { children: 'INVOICE' })
    ] });
    if (v.headerVariant === 'light' || v.headerVariant === 'creative') return jsxs('svg', { viewBox: '0 0 794 130', width: '100%', height: '60', preserveAspectRatio: 'none', 'aria-hidden': 'true', children: [
      jsx('rect', { x: 0, y: 0, width: 794, height: 130, fill: '#ffffff' }),
      jsx('polygon', { points: '0,0 355,0 260,130 0,130', fill: '#111113' }),
      jsx('polygon', { points: '340,0 375,0 295,130 260,130', fill: tca(229,37,42,0.45) }),
      jsx('polygon', { points: '365,0 400,0 325,130 290,130', fill: tc('#e5252a') }),
      jsx('circle', { cx: 58, cy: 64, r: 14, fill: tc('#e5252a') }),
      jsx('rect', { x: '82', y: '56', width: '90', height: '10', rx: '2', fill: '#ffffff' }),
      jsx('text', { x: 720, y: 56, fill: tc('#e5252a'), fontSize: 26, fontWeight: 900, textAnchor: 'end' }, { children: 'QUOTATION' }),
      jsx('rect', { x: 580, y: 70, width: 140, height: 18, rx: 9, fill: tca(229,37,42,0.15) }),
      jsx('rect', { x: 0, y: 124, width: 794, height: 6, fill: tc('#e5252a') })
    ] });
    // rail
    return jsxs('svg', { viewBox: '0 0 794 130', width: '100%', height: '60', preserveAspectRatio: 'none', 'aria-hidden': 'true', children: [
      jsx('rect', { x: 0, y: 0, width: 794, height: 130, fill: '#ffffff' }),
      jsx('rect', { x: 0, y: 0, width: 14, height: 130, fill: '#0f172a' }),
      jsx('rect', { x: 14, y: 0, width: 780, height: 4, fill: '#0f172a' }),
      jsx('rect', { x: 36, y: 36, width: 44, height: 44, rx: 8, fill: '#0f172a' }),
      jsx('rect', { x: 92, y: 44, width: 160, height: 12, rx: 2, fill: '#0f172a' }),
      jsx('rect', { x: 92, y: 62, width: 110, height: 8, rx: 2, fill: '#475569' }),
      jsx('text', { x: 720, y: 56, fill: '#0f172a', fontSize: 24, fontWeight: 900, textAnchor: 'end' }, { children: 'FINTECH' }),
      jsx('rect', { x: 560, y: 68, width: 160, height: 18, rx: 4, fill: 'rgba(15,23,42,0.08)' })
    ] });
  };

  return jsxs('div', { className: 'page finance-page tmpl-page', 'data-spec-page': 'templates', 'data-tmpl-layout': 'page', children: [
    jsxs('div', { className: 'tmpl-grid', children: [
      // LEFT - gallery
      jsxs('div', { className: 'tmpl-gallery', 'data-tmpl-gallery': 'true', children: [
        jsxs('div', { className: 'tmpl-gallery__head', style: { marginBottom: '14px' }, children: [
          jsxs('h3', { style: { fontSize: '15px', fontWeight: '700', letterSpacing: '-0.01em' }, children: ['Template Library ', jsxs('span', { style: { color: 'var(--muted)', fontWeight: '500', fontSize: '12px' } })] }),
          // jsx('p', { className: 'muted', style: { fontSize: '12.5px', marginTop: '4px', lineHeight: 1.45 }, children: 'Each layout is a different A4 design (header, line-items header, settlement & footer). Pick one - the preview on the right re-renders in that exact template.' })
        ] }),
        TEMPLATE_META.map((t) => {
          const isSel = t.id === selected;
          const isDef = defaultIds.has(t.id);
          setTplPalette(t.id, colors[t.id] || '');
          const tagColor = tc(t.accent === SPEC.slate ? SPEC.indigo : t.accent);
          return jsxs('div', {
            key: t.id, className: 'tmpl-card' + (isSel ? ' is-selected' : '') + (isDef ? ' is-default' : ''), 'data-template-card': t.id, 'data-default': isDef ? 'true' : 'false',
            onClick: () => onSelectTemplate(t.id),
            children: [
              jsx('div', { className: 'tmpl-card__swatch', children: [swatch(t)] }),
              jsxs('div', { className: 'tmpl-card__body', children: [
                jsxs('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }, children: [
                  jsxs('b', { style: { fontSize: '14px', letterSpacing: '-0.01em', display: 'inline-flex', alignItems: 'center', gap: '8px' }, children: [t.name, isDef ? jsxs('span', { className: 'tmpl-default-pill', 'data-default-pill': t.id, children: [jsx(Icon, { name: 'check' }), 'Default'] }) : null] }),
                  jsx('span', { className: 'tmpl-card__tag', style: { color: tagColor }, children: t.tag })
                ] }),
                jsx('p', { className: 'muted', style: { fontSize: '12.5px', lineHeight: 1.5, margin: '6px 0 10px' }, children: t.desc }),
                jsxs('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' }, children: t.badges.map((b, i) => jsx('span', { key: i, className: 'tmpl-badge', children: b })) })
              ] }),
              isSel ? jsxs('div', { className: 'tmpl-card__pick', style: { color: tagColor }, children: [jsx(Icon, { name: 'check' }), 'Selected'] }) : null
            ]
          }, t.id);
        })
      ] }),
      // RIGHT - live preview
      jsxs('div', { className: 'tmpl-preview', 'data-spec-preview': active.id, children: [
        jsxs('div', { className: 'tmpl-preview__bar', children: [
          jsxs('span', { style: { fontSize: '12px', fontWeight: '700', letterSpacing: '0.03em' }, children: ['LIVE PREVIEW ', jsxs('i', { className: 'muted', style: { fontWeight: '500' }, children: ['\u00b7 ' + active.name + ' \u00b7 ' + (kind === 'invoice' ? 'Tax Invoice' : 'Quotation')] })] }),
          jsxs('div', { className: 'tmpl-color', 'data-tmpl-color': active.id, children: [
            jsx('span', { className: 'tmpl-color__label', children: 'Colour' }),
            ...TPL_PRESETS.map((hex) => jsx('button', {
              key: hex, type: 'button', className: 'tmpl-swatch' + ((colors[active.id] || TPL_BASE_COLOR[active.id]).toLowerCase() === hex.toLowerCase() ? ' is-on' : ''),
              'data-color': hex, title: hex, 'aria-label': 'Use colour ' + hex, style: { background: hex }, onClick: () => pickColor(active.id, hex)
            })),
            jsx('input', { type: 'color', id: 'tpl-color-input', className: 'tmpl-color__input', 'aria-label': 'Custom colour', value: (colors[active.id] || TPL_BASE_COLOR[active.id]).toLowerCase(), onChange: (e) => pickColor(active.id, e.target.value) }),
            jsx('button', { type: 'button', id: 'tpl-color-reset', className: 'btn btn--sm btn--ghost', disabled: !colors[active.id], onClick: () => pickColor(active.id, ''), children: 'Reset' })
          ] }),
          jsxs('div', { className: 'row', style: { gap: '6px' }, children: [
            jsxs('span', { className: 'tmpl-kpi', children: ['Sheet ', jsx('b', { children: '794 \u00d7 1050' })] }),
            jsxs('span', { className: 'tmpl-kpi', children: ['Page', jsx('b', { children: 'A4' })] })
          ] }),
          jsxs('div', { className: 'tmpl-preview__actions', children: [
            jsxs('button', { className: 'btn btn--sm btn--outline', type: 'button', onClick: onToggleKind, children: [
              jsx(Icon, { name: kind === 'invoice' ? 'finance' : 'check' }),
              kind === 'invoice' ? 'Preview Quotation' : 'Preview Invoice'
            ] }),
            jsxs('button', { className: 'btn btn--sm btn--primary', type: 'button', onClick: onSetDefault, children: [
              jsx(Icon, { name: 'check' }), saved ? 'Saved as Default' : 'Set as Default'
            ] })
          ] })
        ] }),
        jsx('div', { className: 'tmpl-preview__stage', children: previewSheet })
      ] })
    ] })
  ] });
}

// ==========================================================================
// END TEMPLATE SELECTION PAGE
// ==========================================================================



function FinancePage({ route }) {
  const globalState = useGlobalState();
  const activeSub =
    route.sub === 'templates' ? 'templates' :
    route.sub === 'propagations' ? 'propagations' :
    route.sub === 'commissions' ? 'commissions' :
    (route.sub === 'settings' || route.sub === 'tax-banking' || route.sub === 'config') ? 'settings' :
    'invoices';

  // Full-page invoice editor (create / edit)
  const [invoiceEditor, setInvoiceEditor] = useState(null);
  useEffect(() => {
    const onEdit = (ev) => setInvoiceEditor({ invoice: ev.detail || null });
    window.addEventListener('financeEditInvoice', onEdit);
    return () => window.removeEventListener('financeEditInvoice', onEdit);
  }, []);
  useEffect(() => { setInvoiceEditor(null); }, [activeSub]);

  // Template selection state (persisted in MongoDB via /api/settings/preferences)
  const readTplDefault = () => {
    try {
      const srv = typeof window !== 'undefined' && window.__tlPreferences && window.__tlPreferences.templateDefault;
      if (srv && typeof srv === 'object' && (srv.selected || srv.kind)) return srv;
      return JSON.parse(localStorage.getItem('tessly:templateDefault') || 'null');
    } catch (e) { return null; }
  };
  const savedTpl = readTplDefault();
  const [tplKind, setTplKind] = useState(() => (savedTpl && (savedTpl.kind === 'invoice' || savedTpl.kind === 'quotation')) ? savedTpl.kind : 'invoice');
  const [tplSelected, setTplSelected] = useState(() => (savedTpl && TEMPLATE_META.some((t) => t.id === savedTpl.selected)) ? savedTpl.selected : 'classic');
  const [tplSaved, setTplSaved] = useState(false);
  const [tplDefault, setTplDefault] = useState(() => readTplDefault());

  useEffect(() => {
    const onPrefs = (ev) => {
      const td = ev?.detail?.templateDefault;
      if (td && typeof td === 'object') {
        setTplDefault(td);
        if (td.kind === 'invoice' || td.kind === 'quotation') setTplKind(td.kind);
        if (td.selected && TEMPLATE_META.some((t) => t.id === td.selected)) setTplSelected(td.selected);
      }
    };
    window.addEventListener('tessly:preferences-loaded', onPrefs);
    return () => window.removeEventListener('tessly:preferences-loaded', onPrefs);
  }, []);

  const handleTplToggleKind = () => {
    const next = tplKind === 'invoice' ? 'quotation' : 'invoice';
    setTplKind(next);
    const byK = (readTplDefault() && readTplDefault().byKind) || {};
    if (byK[next] && TEMPLATE_META.some((t) => t.id === byK[next])) {
      setTplSelected(byK[next]);
    }
  };
  const handleSetTplDefault = () => {
    const prev = readTplDefault() || {};
    const next = { kind: tplKind, selected: tplSelected, byKind: { ...(prev.byKind || {}), [tplKind]: tplSelected } };
    try { localStorage.setItem('tessly:templateDefault', JSON.stringify(next)); } catch (e) {}
    if (typeof window !== 'undefined' && window.__tlSavePreferences) {
      window.__tlSavePreferences({ templateDefault: next });
    }
    setTplDefault(next);
    setTplSaved(true);
    setTimeout(() => setTplSaved(false), 1800);
  };

  const [activeSettingsSection, setActiveSettingsSection] = useState(() => {
    const p = location.pathname;
    if (p.includes('banking') || p.includes('wire') || p.includes('bankDetails')) return 'bankDetails';
    if (p.includes('gst') || p.includes('slab') || p.includes('gstSettings')) return 'gstSettings';
    return 'invoiceSender';
  });

  useEffect(() => {
    const p = location.pathname;
    if (p.includes('banking') || p.includes('wire') || p.includes('bankDetails')) setActiveSettingsSection('bankDetails');
    else if (p.includes('gst') || p.includes('slab') || p.includes('gstSettings')) setActiveSettingsSection('gstSettings');
    else if (p.includes('settings')) setActiveSettingsSection('invoiceSender');
  }, [route.param, route.sub]);

  const settingsTabs = [
    { id: 'invoiceSender', label: 'Invoice Sender', icon: 'finance', desc: 'Legal entity, registered address, corporate tax identifiers, and authorized signatory.' },
    { id: 'bankDetails', label: 'Banking & Wire', icon: 'deals', desc: 'Settlement bank accounts, RTGS/NEFT/IFSC clearing, international SWIFT routing, and UPI QR codes.' },
    { id: 'gstSettings', label: 'GST & HSN Slabs', icon: 'receipt', desc: 'Statutory GST slabs, default SAC codes, CGST/SGST/IGST rates, and Export LUT reference.' }
  ];

  const curSettingsSection = settingsTabs.find(s => s.id === activeSettingsSection) || settingsTabs[0];

  const titleText =
    activeSub === 'invoices' ? (invoiceEditor ? (invoiceEditor.invoice ? 'Edit Tax Invoice' : 'Create Tax Invoice') : 'Tax Invoices') :
    activeSub === 'propagations' ? 'Propagations' :
    activeSub === 'commissions' ? 'Commissions' :
    activeSub === 'templates' ? 'Document Templates' :
    'Tax, Banking & Invoice Settings';

  const subText =
    activeSub === 'invoices' ? 'Statutory GST-compliant commercial invoices, tax regimes, and inward payment tracking.' :
    activeSub === 'propagations' ? 'Commercial proposals, itemized deliverables, and formal client commitments.' :
    activeSub === 'commissions' ? 'What the team has earned on won deals, and when it is paid.' :
    activeSub === 'templates' ? 'Spec-faithful A4 layout picker for invoice & commercial propagation documents.' :
    curSettingsSection.desc;

  // Open New Invoice (full page)
  const handleNewInvoice = () => setInvoiceEditor({ invoice: null });

  const handleNewInvoiceModalLegacy = () => {
    openDrawer(
      jsx(CreateInvoiceModal, {
        onClose: () => openDrawer(null),
        onSuccess: () => {
          openDrawer(null);
          window.dispatchEvent(new CustomEvent('finance:refresh'));
        }
      })
    );
  };

  // Open New Propagation Modal
  const handleNewPropagation = () => {
    openDrawer(
      jsx(CreatePropagationModal, {
        onClose: () => openDrawer(null),
        onSuccess: () => {
          openDrawer(null);
          window.dispatchEvent(new CustomEvent('finance:refresh'));
        }
      })
    );
  };

  return jsxs('div', {
    className: 'page finance-page commissions-page',
    children: [
      // Top Header
      jsx(PageHeader, {
        crumbs: [{ label: 'Invoice' }, { label: titleText }],
        title: titleText,
        sub: subText,
        // Templates: Preview / Set as Default render in the Live Preview bar (TemplateSelectionView).
        actions: activeSub === 'settings' ? null : activeSub === 'templates' ? null && jsxs('div', {
          className: 'row',
          style: { gap: '8px' },
          children: [
            jsxs('button', {
              className: 'btn btn--outline magnetic',
              type: 'button',
              onClick: handleTplToggleKind,
              children: [
                jsx(Icon, { name: tplKind === 'invoice' ? 'finance' : 'check' }),
                tplKind === 'invoice' ? 'Preview Quotation' : 'Preview Invoice'
              ]
            }),
            jsxs('button', {
              className: 'btn btn--primary magnetic',
              type: 'button',
              onClick: handleSetTplDefault,
              children: [jsx(Icon, { name: 'check' }), tplSaved ? 'Saved as Default' : 'Set as Default']
            })
          ]
        }) : undefined
      }),

      // Navigation Tabs (Sections on top inside header container when in Tax & Banking Settings)
      activeSub === 'settings' ? jsx(Tabs, {
        active: activeSettingsSection,
        label: 'Tax & Banking Sections',
        items: settingsTabs.map(s => ({
          id: s.id,
          href: `/finance/settings/${s.id}`,
          label: s.label,
          icon: s.icon
        }))
      }) : undefined,

      // Active Section View
      activeSub === 'invoices' && invoiceEditor && jsx(InvoiceBuilderPage, {
        invoice: invoiceEditor.invoice,
        onClose: () => setInvoiceEditor(null)
      }, 'invoice-editor-' + (invoiceEditor.invoice ? invoiceEditor.invoice._id : 'new')),
      activeSub === 'invoices' && !invoiceEditor && jsx(TaxInvoicesView, { openId: route.param, onNewInvoice: handleNewInvoice }, 'invoices'),
      activeSub === 'propagations' && jsx(CommercialPropagationsView, { openId: route.param, onNewPropagation: handleNewPropagation }, 'propagations'),
      activeSub === 'commissions' && jsx(CommissionsView, {}, 'commissions'),
      activeSub === 'templates' && jsx(TemplateSelectionView, {
        kind: tplKind, selected: tplSelected, saved: tplSaved, defaultTpl: tplDefault,
        onToggleKind: handleTplToggleKind, onSelectTemplate: setTplSelected, onSetDefault: handleSetTplDefault
      }, 'templates'),
      activeSub === 'settings' && jsx(FinanceSettingsView, { activeSection: activeSettingsSection }, 'settings')
    ]
  });
}

export { FinancePage as default };
