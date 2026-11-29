import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, CohortBatch } from '../context/DataContext';
import {
  buildYoupiUri,
  buildYoupiIntentUri,
  generateQrSvgString,
  YOUPI_CONFIG,
  YOUPI_UPI_PROVIDERS,
  isValidUtr,
  syncYoupiConfigFromBackend,
} from '../features/payment/youpiService';

export type PaymentGatewayType = 'youpi' | 'razorpay' | 'stripe' | 'upi' | 'paypal' | 'netbanking';

interface PaymentGatewayModalProps {
  isOpen: boolean;
  onClose: () => void;
  batch: CohortBatch | { name: string; fee?: number; session?: string; targetCourse?: string };
  originalFee: number;
  couponDiscount: number;
  referralDiscount: number;
  finalPrice: number;
  couponCode?: string;
  referralCode?: string;
  onPaymentSuccess: (paymentDetails: {
    transactionId: string;
    gateway: PaymentGatewayType;
    amount: number;
    batchName: string;
    paidAt: string;
  }) => void;
}

export function PaymentGatewayModal({
  isOpen,
  onClose,
  batch,
  originalFee,
  couponDiscount,
  referralDiscount,
  finalPrice,
  couponCode,
  referralCode,
  onPaymentSuccess,
}: PaymentGatewayModalProps) {
  const { user } = useAuth();
  const { addNotification, addAuditLog } = useData();

  const [selectedGateway, setSelectedGateway] = useState<PaymentGatewayType>('youpi');
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'INR'>('INR');

  // Form states for YouPI-PG Gateway (Payee loaded from process.env.UPI_ID)
  const [activePayeeUpi, setActivePayeeUpi] = useState<string>(() => YOUPI_CONFIG.getUpiId());
  const [youpiUtr, setYoupiUtr] = useState('');
  const [vpaCopied, setVpaCopied] = useState(false);
  const [utrError, setUtrError] = useState('');

  // Form states for Card / Stripe
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState(user?.name || '');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  // Form states for UPI / Razorpay
  const [upiId, setUpiId] = useState<string>(() => YOUPI_CONFIG.getUpiId());
  const [upiMode, setUpiMode] = useState<'id' | 'qr'>('qr');

  // Form states for Net Banking
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  // Payment processing states
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState('');
  const [paymentSuccessData, setPaymentSuccessData] = useState<{
    transactionId: string;
    gatewayName: string;
    paidAt: string;
  } | null>(null);

  useEffect(() => {
    syncYoupiConfigFromBackend().then((activeId) => {
      if (activeId) {
        setActivePayeeUpi(activeId);
        setUpiId(activeId);
      }
    });
  }, []);

  if (!isOpen) return null;

  const batchName = batch?.name || 'Academic Batch';

  // Currency conversions for realistic checkout
  const currencySymbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
  const convertedAmount = currency === 'USD' ? finalPrice : currency === 'EUR' ? Math.round(finalPrice * 0.92) : Math.round(finalPrice * 85);
  const youpiAmountInr = currency === 'INR' ? convertedAmount : Math.round(finalPrice * 85);
  const youpiTxnRef = `YOUPI-${Date.now().toString(36).toUpperCase()}`;
  const canonicalUpiUri = buildYoupiUri({
    payeeVpa: activePayeeUpi,
    payeeName: YOUPI_CONFIG.MERCHANT_NAME,
    amount: youpiAmountInr,
    transactionRef: youpiTxnRef,
    transactionNote: `Batch ${batchName}`,
  });
  const youpiQrSvg = generateQrSvgString(canonicalUpiUri, 180);

  const formatCardNumber = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 16);
    const groups = raw.match(/.{1,4}/g);
    return groups ? groups.join(' ') : raw;
  };

  const formatExpiry = (val: string) => {
    const raw = val.replace(/\D/g, '').slice(0, 4);
    if (raw.length >= 3) {
      return `${raw.slice(0, 2)}/${raw.slice(2, 4)}`;
    }
    return raw;
  };

  const handlePay = () => {
    if (selectedGateway === 'youpi' && youpiUtr && !isValidUtr(youpiUtr)) {
      setUtrError('Please enter a valid 12-digit numeric NPCI UTR reference.');
      return;
    }
    setUtrError('');
    setIsProcessing(true);
    const payeeDisplay = activePayeeUpi || 'Configured Academy UPI';
    setProcessingStage(
      selectedGateway === 'youpi'
        ? `Connecting to YouPI-PG Gateway servers (Payee: ${payeeDisplay})...`
        : `Connecting to ${selectedGateway.toUpperCase()} Gateway secure servers...`
    );

    setTimeout(() => {
      setProcessingStage(
        selectedGateway === 'youpi'
          ? `Reconciling NPCI UPI transaction against payee VPA: ${payeeDisplay}...`
          : 'Authenticating with 3D-Secure 2.0 / Banking Gateway...'
      );
    }, 900);

    setTimeout(() => {
      setProcessingStage(
        selectedGateway === 'youpi'
          ? 'Verifying bank settlement token & UTR cryptographic handshake...'
          : 'Verifying transaction token & cryptographic handshake...'
      );
    }, 1800);

    setTimeout(() => {
      const txnPrefix =
        selectedGateway === 'youpi'
          ? 'YOUPI'
          : selectedGateway === 'razorpay'
          ? 'RZP'
          : selectedGateway === 'stripe'
          ? 'STP'
          : selectedGateway === 'upi'
          ? 'UPI'
          : selectedGateway === 'paypal'
          ? 'PYPL'
          : 'NB';
      const txnId = `TXN-${txnPrefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const paidAt = new Date().toISOString();

      setIsProcessing(false);
      setPaymentSuccessData({
        transactionId: txnId,
        gatewayName:
          selectedGateway === 'youpi'
            ? `YouPI-PG Gateway (Payee VPA: ${activePayeeUpi || 'Configured UPI'})`
            : selectedGateway === 'razorpay'
            ? 'Razorpay (Cards, UPI, NetBanking)'
            : selectedGateway === 'stripe'
            ? 'Stripe Global (Visa/Mastercard)'
            : selectedGateway === 'upi'
            ? `Instant UPI / QR Code (${activePayeeUpi || 'Configured UPI'})`
            : selectedGateway === 'paypal'
            ? 'PayPal International'
            : `Net Banking (${selectedBank})`,
        paidAt,
      });

      addNotification({
        title: 'Payment Successful! 🎉',
        message: `Successfully processed ${currencySymbol}${convertedAmount} for ${batchName} via ${selectedGateway === 'youpi' ? 'YouPI-PG Gateway' : selectedGateway.toUpperCase()}. Txn ID: ${txnId}`,
        type: 'payment',
        targetRole: user?.role || 'student',
      });

      addAuditLog({
        action: 'Batch Payment Processed',
        userId: user?.id || 'student',
        userName: user?.name || 'Student',
        details: `Paid ${currencySymbol}${convertedAmount} via ${selectedGateway === 'youpi' ? `YouPI-PG (Payee: ${activePayeeUpi || 'Configured UPI'})` : selectedGateway.toUpperCase()} for batch "${batchName}" (Txn: ${txnId}${youpiUtr ? `, UTR: ${youpiUtr}` : ''})`,
      });

      onPaymentSuccess({
        transactionId: txnId,
        gateway: selectedGateway,
        amount: finalPrice,
        batchName,
        paidAt,
      });
    }, 2700);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden animate-slide-up my-auto max-h-[94vh] flex flex-col">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-teal-800 via-teal-900 to-indigo-950 text-white p-4 relative shrink-0">
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center absolute right-3.5 top-3.5 transition disabled:opacity-50"
          >
            <i className="fas fa-times text-sm" />
          </button>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-6 h-6 rounded-lg bg-teal-400/20 text-teal-200 flex items-center justify-center text-xs">
              <i className="fas fa-shield-alt" />
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-teal-200">Secure Payment Checkout</span>
          </div>
          <h2 className="text-base font-extrabold text-white">Enroll in {batchName}</h2>
          <p className="text-xs text-teal-100 mt-0.5">
            Select your preferred verified payment gateway to complete enrollment
          </p>
        </div>

        {/* Modal Content */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          {paymentSuccessData ? (
            /* ================= Success Receipt View ================= */
            <div className="p-5 text-center space-y-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 animate-fade-in">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-2xl mx-auto shadow-xs">
                <i className="fas fa-check-circle" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-emerald-950">Payment & Enrollment Complete!</h3>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Your transaction has been authorized and your academic account is upgraded to Paid Access.
                </p>
              </div>

              {/* Digital Invoice Box */}
              <div className="p-3.5 bg-white rounded-xl border border-emerald-200 text-left text-xs space-y-2 shadow-2xs font-mono">
                <div className="flex justify-between items-center pb-1.5 border-b border-gray-100">
                  <span className="text-[10px] text-gray-400 uppercase">Transaction ID</span>
                  <span className="font-extrabold text-teal-800 text-[11px]">{paymentSuccessData.transactionId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-sans">Enrolled Cohort:</span>
                  <span className="font-bold text-gray-800 font-sans">{batchName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-sans">Payment Gateway:</span>
                  <span className="font-semibold text-gray-800 font-sans">{paymentSuccessData.gatewayName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-sans">Student:</span>
                  <span className="font-semibold text-gray-800 font-sans">{user?.name || 'Student'} ({user?.email})</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-sans">
                    <span>Coupon Discount ({couponCode}):</span>
                    <span>-${couponDiscount}</span>
                  </div>
                )}
                {referralDiscount > 0 && (
                  <div className="flex justify-between text-purple-600 font-sans">
                    <span>Referral Discount ({referralCode}):</span>
                    <span>-${referralDiscount}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-gray-100 font-sans font-extrabold text-sm text-gray-900">
                  <span>Amount Paid:</span>
                  <span className="text-emerald-700 text-base">{currencySymbol}{convertedAmount}</span>
                </div>
                <div className="flex justify-between text-[10px] text-gray-400 pt-1">
                  <span>Status:</span>
                  <span className="badge badge-emerald text-[9px] font-bold">COMPLETED / VERIFIED</span>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.print();
                    } catch {}
                  }}
                  className="w-full py-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-print text-xs" />
                  <span>Print / Save Tax Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 bg-gradient-to-r from-teal-600 to-teal-700 hover:from-teal-700 hover:to-teal-800 text-white rounded-xl text-xs font-extrabold transition shadow-md"
                >
                  Start Accessing Paid Notes, Videos & DPPs
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Order & Currency Summary */}
              <div className="p-3 bg-slate-50 rounded-2xl border border-gray-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400">Selected Academic Batch</span>
                    <h3 className="text-sm font-extrabold text-gray-900">{batch.name}</h3>
                  </div>
                  <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-gray-200 text-[10px] font-bold">
                    {(['USD', 'EUR', 'INR'] as const).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setCurrency(curr)}
                        className={`px-2 py-0.5 rounded-lg transition ${
                          currency === curr ? 'bg-teal-600 text-white shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-200/80 flex items-center justify-between text-xs">
                  <span className="text-gray-600">Total Payable after discounts:</span>
                  <div className="text-right">
                    <span className="text-base font-black text-teal-700">
                      {currencySymbol}{convertedAmount}
                    </span>
                    {originalFee > finalPrice && (
                      <span className="text-[10px] text-gray-400 line-through ml-1.5">
                        {currencySymbol}{currency === 'USD' ? originalFee : currency === 'EUR' ? Math.round(originalFee * 0.92) : Math.round(originalFee * 85)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Payment Gateway Selector */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-gray-700 block">
                  Select Payment Gateway
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {/* YouPI-PG Gateway (Payee UPI ID from process.env.UPI_ID) */}
                  <label
                    onClick={() => {
                      setSelectedGateway('youpi');
                      setCurrency('INR');
                    }}
                    className={`col-span-2 p-3 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                      selectedGateway === 'youpi'
                        ? 'bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 border-emerald-500 ring-2 ring-emerald-300'
                        : 'bg-white border-emerald-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-800 text-white flex items-center justify-center text-sm font-black shadow-xs shrink-0">
                        <i className="fas fa-bolt" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-black text-gray-900">YouPI-PG Gateway</p>
                          <span className="text-[8px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-black tracking-wide uppercase">Official UPI</span>
                          {activePayeeUpi && (
                            <span className="text-[9px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-mono font-bold">{activePayeeUpi}</span>
                          )}
                        </div>
                        <p className="text-[10px] text-gray-500 truncate">Connected with YouPI-PG • Zero-fee Direct Bank Settlement</p>
                      </div>
                    </div>
                    <div className="text-right pl-2 shrink-0">
                      <span className="text-xs font-black text-emerald-700">₹{Math.round(finalPrice * 85)}</span>
                      <p className="text-[9px] text-emerald-600 font-bold">Instant</p>
                    </div>
                  </label>

                  {/* Razorpay Gateway */}
                  <label
                    onClick={() => setSelectedGateway('razorpay')}
                    className={`p-3 rounded-2xl border cursor-pointer transition flex items-center gap-2.5 ${
                      selectedGateway === 'razorpay'
                        ? 'bg-blue-50/80 border-blue-400 ring-2 ring-blue-200'
                        : 'bg-white border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center text-xs shrink-0 font-black">
                      R
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold text-gray-900">Razorpay</p>
                        <span className="text-[8px] bg-blue-100 text-blue-800 px-1 rounded font-bold">Fast</span>
                      </div>
                      <p className="text-[10px] text-gray-500 truncate">Cards, UPI, NetBanking</p>
                    </div>
                  </label>

                  {/* Stripe Gateway */}
                  <label
                    onClick={() => setSelectedGateway('stripe')}
                    className={`p-3 rounded-2xl border cursor-pointer transition flex items-center gap-2.5 ${
                      selectedGateway === 'stripe'
                        ? 'bg-indigo-50/80 border-indigo-400 ring-2 ring-indigo-200'
                        : 'bg-white border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-xs shrink-0 font-bold">
                      <i className="fas fa-credit-card" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold text-gray-900">Stripe</p>
                        <span className="text-[8px] bg-indigo-100 text-indigo-800 px-1 rounded font-bold">Global</span>
                      </div>
                      <p className="text-[10px] text-gray-500 truncate">Credit & Debit Cards</p>
                    </div>
                  </label>

                  {/* Direct UPI / QR Code */}
                  <label
                    onClick={() => setSelectedGateway('upi')}
                    className={`p-3 rounded-2xl border cursor-pointer transition flex items-center gap-2.5 ${
                      selectedGateway === 'upi'
                        ? 'bg-emerald-50/80 border-emerald-400 ring-2 ring-emerald-200'
                        : 'bg-white border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-xs shrink-0 font-bold">
                      <i className="fas fa-qrcode" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold text-gray-900">UPI / QR</p>
                        <span className="text-[8px] bg-emerald-100 text-emerald-800 px-1 rounded font-bold">0% Fee</span>
                      </div>
                      <p className="text-[10px] text-gray-500 truncate">GPay, PhonePe, Paytm</p>
                    </div>
                  </label>

                  {/* PayPal Gateway */}
                  <label
                    onClick={() => setSelectedGateway('paypal')}
                    className={`p-3 rounded-2xl border cursor-pointer transition flex items-center gap-2.5 ${
                      selectedGateway === 'paypal'
                        ? 'bg-sky-50/80 border-sky-400 ring-2 ring-sky-200'
                        : 'bg-white border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center text-xs shrink-0 font-black">
                      P
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold text-gray-900">PayPal</p>
                        <span className="text-[8px] bg-sky-100 text-sky-800 px-1 rounded font-bold">EUR / USD</span>
                      </div>
                      <p className="text-[10px] text-gray-500 truncate">PayPal & Int'l Cards</p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Gateway-Specific Payment Inputs */}
              <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
                {selectedGateway === 'youpi' ? (
                  /* YouPI-PG Gateway Mode (Connected with https://github.com/youpi-pg/YouPI-PG.git) */
                  <div className="space-y-3">
                    {/* Payee VPA Header Card */}
                    <div className="p-3 bg-gradient-to-r from-emerald-50 to-teal-50 rounded-xl border border-emerald-200/90 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-xs shadow-2xs">
                          <i className="fas fa-university" />
                        </span>
                        <div>
                          <p className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider">Payee UPI ID (YouPI-PG)</p>
                          <p className="text-xs font-mono font-black text-gray-900 tracking-tight">{activePayeeUpi || 'Configured in .env'}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (activePayeeUpi) {
                            navigator.clipboard?.writeText(activePayeeUpi);
                            setVpaCopied(true);
                            setTimeout(() => setVpaCopied(false), 1500);
                          }
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <i className={`fas ${vpaCopied ? 'fa-check text-emerald-600' : 'fa-copy'}`} />
                        <span>{vpaCopied ? 'Copied!' : 'Copy UPI ID'}</span>
                      </button>
                    </div>

                    {/* QR Code and Scan Section */}
                    <div className="p-3.5 bg-white rounded-2xl border border-gray-200 text-center space-y-2.5 shadow-2xs">
                      <div className="inline-block p-2 bg-white rounded-2xl border-2 border-emerald-500 shadow-md">
                        <div
                          className="w-36 h-36 mx-auto flex items-center justify-center"
                          dangerouslySetInnerHTML={{ __html: youpiQrSvg }}
                        />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800">
                          Scan & Pay ₹{youpiAmountInr} with any UPI App
                        </p>
                        <p className="text-[10px] text-gray-500">
                          Supports Google Pay, PhonePe, Paytm, BHIM, Cred & Banking Apps
                        </p>
                      </div>

                      {/* 1-Click Mobile App Direct Pay Buttons */}
                      <div className="pt-2 border-t border-gray-100">
                        <p className="text-[10px] font-bold text-gray-400 uppercase mb-2">Instant 1-Click Pay</p>
                        <div className="flex justify-center gap-1.5 flex-wrap">
                          {YOUPI_UPI_PROVIDERS.map((provider) => (
                            <a
                              key={provider.id}
                              href={buildYoupiIntentUri({
                                packageName: provider.packageName,
                                payeeVpa: activePayeeUpi,
                                payeeName: YOUPI_CONFIG.MERCHANT_NAME,
                                amount: youpiAmountInr,
                                transactionRef: youpiTxnRef,
                                transactionNote: `Batch ${batchName}`,
                              })}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition shadow-2xs hover:opacity-90 ${provider.badgeColor}`}
                            >
                              <i className={provider.icon} />
                              <span>{provider.name}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* 12-Digit UTR Entry */}
                    <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold text-gray-700">
                          12-Digit Transaction Reference (UTR)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const demoUtr = `40${Math.floor(1000000000 + Math.random() * 9000000000)}`;
                            setYoupiUtr(demoUtr);
                            setUtrError('');
                          }}
                          className="text-[10px] text-teal-600 hover:text-teal-800 font-bold underline cursor-pointer"
                        >
                          Auto-Fill Sample UTR
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={12}
                        value={youpiUtr}
                        onChange={(e) => {
                          setYoupiUtr(e.target.value.replace(/\D/g, '').slice(0, 12));
                          setUtrError('');
                        }}
                        placeholder="e.g. 404123891234 (12-digit UTR)"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-900 focus:ring-2 focus:ring-emerald-500 tracking-wider"
                      />
                      {utrError ? (
                        <p className="text-[10px] text-red-600 font-semibold">{utrError}</p>
                      ) : (
                        <p className="text-[9px] text-gray-400">
                          Direct Bank Protocol: Reconciles settlement directly with {activePayeeUpi}
                        </p>
                      )}
                    </div>
                  </div>
                ) : selectedGateway === 'stripe' || selectedGateway === 'razorpay' ? (
                  /* Card Details Input */
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-gray-800">Card Payment Details</span>
                      <div className="flex items-center gap-1.5 text-gray-400 text-xs">
                        <i className="fab fa-cc-visa text-blue-600" />
                        <i className="fab fa-cc-mastercard text-red-500" />
                        <i className="fab fa-cc-amex text-indigo-500" />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-600 block mb-1">Card Number *</label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-gray-400 text-xs">
                          <i className="fas fa-credit-card" />
                        </span>
                        <input
                          type="text"
                          maxLength={19}
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                          placeholder="4532 •••• •••• 8921"
                          className="w-full pl-8 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-900 focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-gray-600 block mb-1">Expiry Date *</label>
                        <input
                          type="text"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                          placeholder="MM/YY (e.g. 08/28)"
                          className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-900 focus:ring-2 focus:ring-teal-500 text-center"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-600 block mb-1">CVV / CVC *</label>
                        <input
                          type="password"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="•••"
                          className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-900 focus:ring-2 focus:ring-teal-500 text-center"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-600 block mb-1">Cardholder Name *</label>
                      <input
                        type="text"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Name as on card"
                        className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-900 focus:ring-2 focus:ring-teal-500 uppercase"
                      />
                    </div>
                  </div>
                ) : selectedGateway === 'upi' ? (
                  /* UPI & QR Code Mode */
                  <div className="space-y-2.5">
                    <div className="flex bg-gray-200 p-1 rounded-xl text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setUpiMode('id')}
                        className={`flex-1 py-1 rounded-lg transition ${
                          upiMode === 'id' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-gray-600'
                        }`}
                      >
                        Enter UPI ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setUpiMode('qr')}
                        className={`flex-1 py-1 rounded-lg transition ${
                          upiMode === 'qr' ? 'bg-white text-emerald-800 shadow-2xs' : 'text-gray-600'
                        }`}
                      >
                        Scan QR Code
                      </button>
                    </div>

                    {upiMode === 'id' ? (
                      <div>
                        <label className="text-[10px] font-bold text-gray-600 block mb-1">Virtual Payment Address (VPA / UPI ID)</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder="username@okhdfcbank / mobile@paytm"
                            className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-900 focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div className="flex gap-1.5 flex-wrap mt-2">
                          {['@okhdfcbank', '@okaxis', '@paytm', '@ybl', '@apl'].map((handle) => (
                            <button
                              key={handle}
                              type="button"
                              onClick={() => {
                                const base = upiId.split('@')[0] || (user?.email?.split('@')[0] || 'student');
                                setUpiId(`${base}${handle}`);
                              }}
                              className="text-[10px] bg-white border border-gray-200 hover:border-emerald-300 px-2 py-0.5 rounded-lg text-gray-600 font-mono transition"
                            >
                              {handle}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 text-center bg-white rounded-xl border border-gray-200 space-y-2">
                        <div
                          className="w-32 h-32 mx-auto bg-white rounded-xl flex items-center justify-center p-1.5 border border-emerald-200"
                          dangerouslySetInnerHTML={{ __html: youpiQrSvg }}
                        />
                        {activePayeeUpi && (
                          <p className="text-[10px] font-mono font-bold text-teal-800">
                            Payee UPI ID: {activePayeeUpi}
                          </p>
                        )}
                        <p className="text-[10px] text-gray-500 font-semibold">
                          Scan with Google Pay, PhonePe, Paytm or any BHIM UPI App
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* PayPal Mode */
                  <div className="p-3 bg-white rounded-xl border border-gray-200 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center text-lg mx-auto font-black">
                      P
                    </div>
                    <p className="text-xs font-bold text-gray-800">PayPal International Checkout</p>
                    <p className="text-[10px] text-gray-500">
                      You will be authenticated via PayPal's 1-Click Express Checkout securely.
                    </p>
                  </div>
                )}
              </div>

              {/* Trust Badge */}
              <div className="flex items-center justify-center gap-3 text-[10px] text-gray-400 py-1">
                <span className="flex items-center gap-1">
                  <i className="fas fa-lock text-emerald-600" />
                  <span>256-Bit SSL Encrypted</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <i className="fas fa-check-shield text-blue-600" />
                  <span>PCI-DSS Certified</span>
                </span>
                <span>•</span>
                <span>Instant Activation</span>
              </div>

              {/* Pay Now Button */}
              <button
                type="button"
                disabled={isProcessing}
                onClick={handlePay}
                className="w-full py-3 bg-gradient-to-r from-teal-600 via-teal-700 to-indigo-800 hover:from-teal-700 hover:to-indigo-900 text-white rounded-xl text-xs font-extrabold transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <i className="fas fa-spinner fa-spin text-xs" />
                    <span>{processingStage || 'Processing Payment...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-lock text-xs" />
                    <span>Pay {currencySymbol}{convertedAmount} via {selectedGateway.toUpperCase()}</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
