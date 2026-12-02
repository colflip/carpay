import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BadgePercent,
  Banknote,
  Car,
  Check,
  ChevronUp,
  Copy,
  CreditCard,
  Download,
  Fuel,
  Github,
  Image as ImageIcon,
  Landmark,
  Moon,
  PlugZap,
  ReceiptText,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sun,
  Wallet,
  Zap,
} from 'lucide-react';
import OwnCostPanel from './OwnCostPanel';
import SellPanel from './SellPanel';
import {
  buildBuyDetailText,
  computeBuy,
  DEFAULT_BUY_FORM,
  EARLY_MONTH_OPTIONS,
  BUY_FORM_KEY,
  FREE_MONTH_OPTIONS,
  fixedInterestTotal,
  loadBuyForm,
  REPAY_LABEL,
  stateSubsidyAmount,
  MONTH_OPTIONS,
  type BuyForm,
  type TaxRateMode,
  type VehicleType,
  policySubsidy,
  firstBuyRate,
  firstBuyAmount,
  defaultTaxRateMode,
  defaultVesselTax,
  VEHICLE_LABEL,
} from '../models/buyModel';
import {
  computeOwn,
  DEFAULT_OWN_FORM,
  loadOwnForm,
  OWN_FORM_KEY,
  OWN_SOURCES,
  type OwnForm,
} from '../models/ownCostModel';
import {
  computeSell,
  DEFAULT_SELL_FORM,
  loadSellForm,
  SELL_FORM_KEY,
  SELL_SOURCES,
  type SellForm,
} from '../models/sellModel';
import { renderPosterPng } from './sharePoster';
import {
  AnimatedAmount,
  Badge,
  clamp,
  ChipGroup,
  CompositionBar,
  copyText,
  dataUrlToPngFile,
  deductCNY,
  Disclosure,
  fmtCNY,
  fmtPct,
  FormSection,
  GITHUB_URL,
  LabelInput,
  localDateStamp,
  num,
  sanitizeMoney,
  Segmented,
  SummaryGroup,
  SummaryRow,
  Tip,
  ToggleGroup,
  toCNUpper,
} from './shared';

const THEME_KEY = 'carpay:theme';

type TabKey = 'buy' | 'own' | 'sell';

type MoneyKey =
  | 'msrp'
  | 'optionsFee'
  | 'officialDiscount'
  | 'dealerDiscount'
  | 'loanRebate'
  | 'tradeInSubsidy'
  | 'scrapSubsidy'
  | 'firstBuySubsidy'
  | 'insuranceSubsidy'
  | 'otherDiscount'
  | 'purchaseTaxManual'
  | 'vehicleVesselTax'
  | 'compulsoryInsurance'
  | 'commercialInsurance'
  | 'plateFee'
  | 'serviceFee'
  | 'loanAmount'
  | 'earlyRepayFee';

function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="15" className="fill-zinc-900 dark:fill-zinc-100" />
      <text
        x="32"
        y="42"
        textAnchor="middle"
        fontSize="33"
        fontWeight="700"
        fontFamily="system-ui, -apple-system, 'PingFang SC', sans-serif"
        className="fill-white dark:fill-zinc-900"
      >
        ¥
      </text>
      <rect x="17" y="47" width="30" height="4.5" rx="2.25" className="fill-emerald-500" />
    </svg>
  );
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'buy', label: '购车测算' },
  { key: 'own', label: '用车成本' },
  { key: 'sell', label: '卖车损益' },
];

const TAX_MODES: { value: TaxRateMode; label: string }[] = [
  { value: 'full', label: '全额' },
  { value: 'half', label: '减半' },
  { value: 'exempt', label: '免征' },
];

const POLICY_SOURCES: { label: string; url: string }[] = [
  {
    label: '车辆购置税法',
    url: 'https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193038/content.html',
  },
  {
    label: '新能源购置税减免公告',
    url: 'https://fgk.chinatax.gov.cn/zcfgk/c102416/c5207352/content.html',
  },
  {
    label: '车船税优惠政策',
    url: 'https://shanghai.chinatax.gov.cn/zcfw/zcjd/202607/t480874.html',
  },
  {
    label: '交强险条例',
    url: 'https://www.nfra.gov.cn/cbircweb/download/downloadPdf?docId=879939&zcfg=0&itemId=927',
  },
  {
    label: '2026 汽车以旧换新细则',
    url: 'https://www.mofcom.gov.cn/zwgk/zcfb/art/2025/art_2a65998b79af47eaaf2115ef1ce234f9.html',
  },
];

export default function CarPayCalculator() {
  const [tab, setTab] = useState<TabKey>('buy');
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  const [form, setForm] = useState<BuyForm>(loadBuyForm);
  const [ownForm, setOwnForm] = useState<OwnForm>(() => loadOwnForm(form));
  const [sellForm, setSellForm] = useState<SellForm>(() => loadSellForm(ownForm));
  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [exportingImg, setExportingImg] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  const summaryRef = useRef<HTMLDivElement>(null);
  const summaryAsideRef = useRef<HTMLElement>(null);
  const [summaryStickyTop, setSummaryStickyTop] = useState(0);
  const ownSummaryRef = useRef<HTMLDivElement>(null);
  const sellSummaryRef = useRef<HTMLDivElement>(null);
  const [kbOpen, setKbOpen] = useState(false);

  const patch = useCallback((p: Partial<BuyForm>) => setForm((f) => ({ ...f, ...p })), []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      /* 写入失败可忽略（隐私模式等） */
    }
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.setItem(BUY_FORM_KEY, JSON.stringify(form));
    } catch {
      /* 写入失败可忽略（隐私模式等） */
    }
  }, [form]);

  useEffect(() => {
    try {
      localStorage.setItem(OWN_FORM_KEY, JSON.stringify(ownForm));
    } catch {
      /* 写入失败可忽略（隐私模式等） */
    }
  }, [ownForm]);

  useEffect(() => {
    try {
      localStorage.setItem(SELL_FORM_KEY, JSON.stringify(sellForm));
    } catch {
      /* 写入失败可忽略（隐私模式等） */
    }
  }, [sellForm]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  // 软键盘弹出时隐藏移动端底部总价条，避免遮挡正在编辑的输入行
  useEffect(() => {
    const isField = (t: EventTarget | null): boolean =>
      t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) setKbOpen(true);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isField(e.target)) setKbOpen(false);
    };
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // 右侧汇总卡高于视口时，用负 top 把卡片底边吸附在视口下方 20px：
  // sticky top 对超高元素不会生效，必须按实际高度动态计算，并随内容/视口变化重算
  useLayoutEffect(() => {
    const el = summaryAsideRef.current;
    if (!el) return;
    const update = () => {
      const h = el.getBoundingClientRect().height;
      const vh = window.innerHeight;
      const next = h + 60 > vh ? vh - h - 20 : 20;
      setSummaryStickyTop((prev) => (Math.abs(prev - next) < 1 ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [tab]);

  const calc = useMemo(() => computeBuy(form), [form]);

  // 政策模式下补贴额随含税车价与能源类型变化自动重算（写入表单，避免展示值与实际口径脱节）
  useEffect(() => {
    const upd: Partial<BuyForm> = {};
    if (form.tradeInMode === 'policy') {
      const a = String(policySubsidy('tradeIn', form.vehicleType, calc.taxBase).amount);
      if (form.tradeInSubsidy !== a) upd.tradeInSubsidy = a;
    }
    if (form.scrapMode === 'policy') {
      const a = String(policySubsidy('scrap', form.vehicleType, calc.taxBase).amount);
      if (form.scrapSubsidy !== a) upd.scrapSubsidy = a;
    }
    if (form.firstBuyMode === 'policy') {
      const a = String(firstBuyAmount(form.vehicleType, calc.taxBase));
      if (form.firstBuySubsidy !== a) upd.firstBuySubsidy = a;
    }
    // 贷款额度选「全额」时跟随成交价，车价变化后贷款额同步
    if (form.paymentMode === 'mortgage' && form.loanAmountMode === 'full') {
      const a = String(calc.dealPrice);
      if (form.loanAmount !== a) upd.loanAmount = a;
    }
    if (Object.keys(upd).length) patch(upd);
  }, [
    form.tradeInMode,
    form.scrapMode,
    form.firstBuyMode,
    form.vehicleType,
    calc.dealPrice,
    form.tradeInSubsidy,
    form.scrapSubsidy,
    form.firstBuySubsidy,
    form.paymentMode,
    form.loanAmountMode,
    form.loanAmount,
    patch,
  ]);
  // 财政贴息（财金〔2025〕80号）：默认按「1%」政策口径计算
  // 5 万 × 年贴息 1% × 实际还款年数（封顶 3000），不按总期数比例折算。
  // 实际还款年数 = 有提前结清时取结清期数，否则取总期数。
  // 值等于政策值即视为「1%」选中：期数 / 提前还款变化时自动跟随重算；
  // 手动填其它金额则视为经销商承诺的固定贴息，保持不变。
  const subsidyPaidMonths = calc.earlyRepay ? calc.earlySettleMonth : calc.months;
  const policySubsidyValue = String(stateSubsidyAmount(subsidyPaidMonths).amount);
  // 值等于当前政策值即视为「1%」选中（含默认值），重置后也能自动重新亮起
  const isPolicySubsidy = form.stateInterestSubsidy === policySubsidyValue;
  const patchSubsidy = useCallback(
    (v: string) => patch({ stateInterestSubsidy: sanitizeMoney(v) }),
    [patch],
  );
  const applyPolicySubsidy = useCallback(
    () => patch({ stateInterestSubsidy: policySubsidyValue }),
    [policySubsidyValue, patch],
  );
  // 记住上一次的政策值：期数 / 提前还款变化导致政策值改变时，
  // 若表单值仍等于旧政策值（说明处于「1%」模式），则跟随更新到新政策值；
  // 手动填的其它金额不等于旧政策值，保持不变。
  const prevPolicyRef = useRef(policySubsidyValue);
  useEffect(() => {
    const prev = prevPolicyRef.current;
    prevPolicyRef.current = policySubsidyValue;
    if (prev === policySubsidyValue) return;
    if (form.stateInterestSubsidy === prev) patch({ stateInterestSubsidy: policySubsidyValue });
  }, [policySubsidyValue, form.stateInterestSubsidy, patch]);
  const ownCalc = useMemo(() => computeOwn(ownForm), [ownForm]);
  const sellCalc = useMemo(
    () => computeSell(sellForm, form, calc, ownForm),
    [sellForm, form, calc, ownForm],
  );

  const patchOwn = useCallback((p: Partial<OwnForm>) => setOwnForm((f) => ({ ...f, ...p })), []);
  const resetOwn = useCallback(() => setOwnForm(DEFAULT_OWN_FORM), []);

  const patchSell = useCallback((p: Partial<SellForm>) => setSellForm((f) => ({ ...f, ...p })), []);
  const resetSell = useCallback(() => setSellForm(DEFAULT_SELL_FORM), []);

  const setMoney = useCallback(
    (key: MoneyKey, raw: string) => patch({ [key]: sanitizeMoney(raw) } as Partial<BuyForm>),
    [patch],
  );

  // 车船税「免征」是双向开关：取消免征时恢复用户原本填的金额，而不是默认值
  const vesselTaxBackup = useRef(defaultVesselTax('fuel'));

  const setVehicleType = useCallback(
    (vehicleType: VehicleType) => {
      const vessel = defaultVesselTax(vehicleType);
      vesselTaxBackup.current = vessel;
      patch({
        vehicleType,
        purchaseTaxManual: null,
        // 燃油车只能全额征收；新能源保留用户已选的免征档，其余按默认减半
        taxRateMode:
          vehicleType === 'fuel'
            ? 'full'
            : form.taxRateMode === 'exempt'
              ? 'exempt'
              : defaultTaxRateMode(vehicleType),
        vehicleVesselTax: vessel,
      });
    },
    [patch, form.taxRateMode],
  );

  const toggleVesselTaxExempt = useCallback(() => {
    const cur = num(form.vehicleVesselTax);
    if (cur === 0) {
      patch({ vehicleVesselTax: vesselTaxBackup.current || '420' });
      return;
    }
    vesselTaxBackup.current = form.vehicleVesselTax;
    patch({ vehicleVesselTax: '0' });
  }, [form.vehicleVesselTax, patch]);

  const handleCopy = async () => {
    const ok = await copyText(buildBuyDetailText(form, calc));
    if (ok) {
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const renderSummaryPng = async (): Promise<string | null> =>
    renderPosterPng(summaryRef.current, { dark, title: '购车落地测算' });

  const handleShare = async () => {
    if (shareBusy) return;
    const text = buildBuyDetailText(form, calc);
    const copyFallback = async () => {
      const ok = await copyText(text);
      if (ok) {
        setShareCopied(true);
        window.clearTimeout(copyTimer.current);
        copyTimer.current = window.setTimeout(() => setShareCopied(false), 2000);
      }
    };
    if (typeof navigator.share !== 'function') {
      await copyFallback();
      return;
    }
    const fileName = `CarPay-${exportBaseName()}-${localDateStamp()}.png`;
    setShareBusy(true);
    try {
      const probe = new File([new Uint8Array([137])], 'probe.png', {
        type: 'image/png',
      });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] })) {
        const dataUrl = await renderSummaryPng();
        if (dataUrl) {
          await navigator.share({
            files: [dataUrlToPngFile(dataUrl, fileName)],
            title: 'CarPay 购车成本测算',
          });
          return;
        }
      }
      await navigator.share({
        title: 'CarPay 购车成本测算',
        text,
        url: window.location.href,
      });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return; // 用户取消分享
      /* 生成或分享失败继续走降级 */
    } finally {
      setShareBusy(false);
    }
    await copyFallback();
  };

  const exportBaseName = () =>
    (form.modelName.trim() || '未命名车辆').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30);

  const handleExport = () => {
    const text = buildBuyDetailText(form, calc);
    const blob = new Blob(['\ufeff' + text], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CarPay-${exportBaseName()}-${localDateStamp()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportImage = async () => {
    if (!summaryRef.current || exportingImg) return;
    setExportingImg(true);
    try {
      const dataUrl = await renderSummaryPng();
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `CarPay-${exportBaseName()}-${localDateStamp()}.png`;
      a.click();
    } catch {
      /* 截图失败时静默退出，可改用导出 txt */
    } finally {
      setExportingImg(false);
    }
  };

  // 方案标题用「万」作单位保留两位小数，避免长金额挤掉标题
  const loanMetaAmount = `¥${(calc.principal / 10000).toLocaleString('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}万`;

  const taxManualBadge = form.purchaseTaxManual !== null ? <Badge>手动</Badge> : null;
  const taxRateChips = (
    <ToggleGroup
      groupId="carpay-taxmode"
      ariaLabel="购置税档位"
      value={form.taxRateMode}
      onChange={(taxRateMode) => patch({ taxRateMode, purchaseTaxManual: null })}
      options={TAX_MODES.map((m) => ({
        value: m.value,
        label: m.label,
        // 燃油车购置税只能全额征收，减半与免征仅适用于新能源乘用车
        disabled: form.vehicleType === 'fuel' && m.value !== 'full',
      }))}
    />
  );

  const taxScopeValues = (['taxOptions', 'taxOfficial', 'taxDealer', 'taxRebate'] as const).filter(
    (k) => form[k],
  );

  // 构成条按「净现金支出」拆分，各段之和等于落地总价，避免和主数字对不上账
  const interestOutlay = calc.isLoan
    ? Math.max(0, calc.interest + calc.earlyFee - calc.stateSubsidy)
    : 0;
  const barParts = [
    {
      label: '车价',
      value: Math.max(0, calc.dealPrice - calc.subsNonLoan),
      cls: 'bg-zinc-800 dark:bg-zinc-300',
    },
    {
      label: '税费',
      value: calc.purchaseTax + calc.vessel,
      cls: 'bg-amber-500',
    },
    { label: '保险', value: calc.insuranceTotal, cls: 'bg-sky-500' },
    {
      label: '杂费',
      value: calc.feesTotal,
      cls: 'bg-zinc-400 dark:bg-zinc-600',
    },
    ...(interestOutlay > 0 ? [{ label: '利息', value: interestOutlay, cls: 'bg-rose-400' }] : []),
  ];
  // 每期还款本金+利息的精确值见明细行，此处用整数保证单行容纳（首付可能接近成交价）
  const netDeduction = calc.subsNonLoan + (calc.isLoan ? calc.stateSubsidy : 0);
  const netNote = netDeduction > 0 ? `车价与利息已扣除补贴及贴息 ${fmtCNY(netDeduction)}` : '';
  const paidMonths = calc.earlyRepay ? calc.earlySettleMonth : calc.months;
  // 落地总价卡单行现金流摘要：同一行容纳首付/月供/结清；等额本息月供有小数时用紧凑整数
  // 提前结清时展示结清额，否则展示本金/末期月供
  const heroThird = calc.earlyRepay
    ? { label: '结清', value: calc.settleAmount }
    : calc.repayMode === 'bullet'
      ? { label: '到期还本', value: calc.principal }
      : calc.repayMode === 'equalPrincipal'
        ? { label: '末期', value: calc.lastMonthly }
        : { label: '本金', value: calc.principal };
  const hasSubsidyRow =
    form.oldCarMode !== 'none' || calc.insuranceSubsidy > 0 || calc.otherDiscount > 0;
  const fullCompareDelta = calc.total - calc.fullTotal;
  const fullCompareLabel =
    Math.abs(fullCompareDelta) < 0.005
      ? '与全款持平'
      : `贷款${fullCompareDelta > 0 ? '多' : '少'}付 ${fmtCNY(Math.abs(fullCompareDelta))}`;
  const notePieces: string[] = [];
  if (netNote) notePieces.push(netNote);
  if (calc.isLoan) notePieces.push(`全款口径 ${fmtCNY(calc.fullTotal)}，${fullCompareLabel}`);
  notePieces.push('金额均为估算，不构成购车或金融建议；实际费用以经销商、税务与保险公司报价为准。');
  const mergedNote = notePieces.join('；');

  return (
    <div className="min-h-screen overflow-x-clip">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <header className="relative flex items-center justify-between gap-4 border-b border-zinc-200 px-0 pb-3 pt-4 dark:border-zinc-800 sm:px-8">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 sm:flex-nowrap sm:gap-7">
            <div className="flex shrink-0 items-center gap-2.5">
              <LogoMark size={36} />
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="text-base font-semibold leading-none tracking-tight">CarPay</span>
                <span className="hidden truncate text-[14px] text-zinc-500 md:block dark:text-zinc-400">
                  用车全周期成本计算
                </span>
              </div>
            </div>
            <nav
              className="no-scrollbar order-last w-full min-w-0 overflow-x-auto max-sm:-mx-4 max-sm:px-4 sm:order-none sm:w-auto"
              aria-label="功能模块"
            >
              <div className="flex min-w-max gap-3.5 sm:gap-6">
                {TABS.map((t) => {
                  const active = t.key === tab;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(t.key)}
                      className={`relative flex items-center gap-1.5 py-2 text-[15px] transition-colors sm:py-1.5 sm:text-base ${
                        active
                          ? 'font-medium text-zinc-900 dark:text-zinc-50'
                          : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {t.label}
                      {active && (
                        <motion.span
                          layoutId="carpay-tab-underline"
                          className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-zinc-900 dark:bg-zinc-100"
                          transition={{
                            type: 'spring',
                            stiffness: 500,
                            damping: 40,
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2 max-sm:absolute max-sm:right-0 max-sm:top-4">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub 仓库"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 sm:h-9 sm:w-9"
            >
              <Github size={16} strokeWidth={2} aria-hidden />
            </a>
            <button
              type="button"
              aria-label={dark ? '切换到浅色模式' : '切换到深色模式'}
              onClick={() => setDark((d) => !d)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 sm:h-9 sm:w-9"
            >
              {dark ? (
                <Sun size={16} strokeWidth={2} aria-hidden />
              ) : (
                <Moon size={16} strokeWidth={2} aria-hidden />
              )}
            </button>
          </div>
        </header>

        <main className="mt-3 lg:mt-4">
          {/* 直接按 tab 挂载：入场动画交给 CSS，避免退出动画未结束时新面板不渲染 */}
          <div key={tab} role="tabpanel" className="panel-enter">
            {tab === 'buy' ? (
              <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_420px]">
                <form className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {' '}
                    <FormSection
                      icon={Car}
                      title="车辆信息"
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                '确定清空购车测算的全部输入并恢复默认值？此操作不可撤销。',
                              )
                            ) {
                              setForm(DEFAULT_BUY_FORM);
                            }
                          }}
                          className="flex h-9 items-center gap-1 rounded-lg px-2 text-[15px] font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 sm:h-7 sm:px-2 dark:text-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                        >
                          <RotateCcw size={13} strokeWidth={2} aria-hidden />
                          重置
                        </button>
                      }
                    >
                      <div className="py-1.5">
                        <LabelInput
                          id="modelName"
                          label="车辆型号名称"
                          tip="仅作备注，在汇总卡片与导出明细中回显，不参与金额计算。"
                          prefix={null}
                          maxLength={30}
                          value={form.modelName}
                          placeholder="如：比亚迪汉 EV"
                          bigValue
                          onChange={(v) => patch({ modelName: v })}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5">
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">车辆类型</span>
                          <Tip text="决定购置税与车船税的默认档位：燃油车全额 10%、车船税 420 元；插混/增程与纯电按 2026-2027 年新能源政策减半 5%（减税上限 1.5 万元/辆），纯电另免车船税，插混按排量计征。" />
                        </div>
                        <Segmented
                          className="ml-auto"
                          groupId="carpay-vehicle"
                          ariaLabel="车辆类型"
                          value={form.vehicleType}
                          onChange={setVehicleType}
                          options={[
                            { value: 'fuel', label: '燃油', icon: Fuel },
                            { value: 'phev', label: '插混', icon: PlugZap },
                            { value: 'nev', label: '纯电', icon: Zap },
                          ]}
                        />
                      </div>
                    </FormSection>
                    <FormSection icon={Banknote} title="车价构成" iconSize={20}>
                      <div className="py-1.5">
                        <LabelInput
                          id="msrp"
                          label="厂商指导裸车原价"
                          tip="官方指导价中的裸车部分，不含选装、税费与保险。"
                          value={form.msrp}
                          onChange={(v) => setMoney('msrp', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="optionsFee"
                          label="选装包"
                          tip="选装配置合计，计入开票价，随车价一并计税。"
                          value={form.optionsFee}
                          onChange={(v) => setMoney('optionsFee', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="officialDiscount"
                          label="官方优惠"
                          tip="厂家直降、官方限时优惠，冲减成交价；是否同时冲减开票价可在下方计税口径中选择。"
                          value={form.officialDiscount}
                          onChange={(v) => setMoney('officialDiscount', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="dealerDiscount"
                          label="门店优惠"
                          tip="经销商让利与谈定的现金优惠，冲减成交价；是否同时冲减开票价可在下方计税口径中选择。"
                          value={form.dealerDiscount}
                          onChange={(v) => setMoney('dealerDiscount', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="loanRebate"
                          label="贷款返现"
                          tip="贷款渠道返还的佣金，冲减成交价；是否同时冲减开票价可在下方计税口径中选择，默认抵扣。全款购车不适用。"
                          muted={!calc.isLoan}
                          disabled={!calc.isLoan}
                          value={form.loanRebate}
                          onChange={(v) => setMoney('loanRebate', v)}
                        />
                      </div>
                      <div className="pt-1.5">
                        <div className="flex items-center justify-between rounded-xl bg-zinc-100/80 px-3 py-2 dark:bg-zinc-800/50">
                          <span className="flex items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                            成交价
                            <Tip text="裸车原价 + 选装包 − 官方优惠 − 门店优惠 − 贷款返现，是首付、月供与卖车残值的计算基数。" />
                          </span>
                          <span className="text-[15px] font-medium tabular-nums text-zinc-900 dark:text-zinc-50">
                            {fmtCNY(calc.dealPrice)}
                          </span>
                        </div>
                      </div>
                      <div className="py-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className="text-[13px] text-zinc-500 dark:text-zinc-400">
                            计税口径
                          </span>
                          <ChipGroup
                            ariaLabel="计税基数口径"
                            values={taxScopeValues}
                            onToggle={(k) => patch({ [k]: !form[k] } as Partial<BuyForm>)}
                            options={[
                              { value: 'taxOptions', label: '选装计入' },
                              { value: 'taxOfficial', label: '官方优惠抵扣' },
                              { value: 'taxDealer', label: '门店优惠抵扣' },
                              {
                                value: 'taxRebate',
                                label: '贷款返现抵扣',
                                disabled: !calc.isLoan,
                              },
                            ]}
                          />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                            开票价（价税合计）
                            <Tip text="开票价只用于购置税与以旧换新补贴；可手动选择哪些项目进入发票——发票外优惠/返现不计入时开票价会高于成交价，选装不计入时则更低。购置税计税价格 = 开票价 ÷ 1.13。低于税务系统最低计税价时按最低计税价核定，低开发票存在补税风险。" />
                          </span>
                          <span className="text-[15px] font-medium tabular-nums text-zinc-900 dark:text-zinc-50">
                            {fmtCNY(calc.taxBase)}
                            {calc.taxBase !== calc.dealPrice && (
                              <span className="ml-1.5 text-[12px] font-normal text-amber-600 dark:text-amber-400">
                                已按计税口径调整
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </FormSection>
                    <FormSection
                      icon={CreditCard}
                      title="付款方式"
                      titleTip={
                        <Tip text="全款一次付清车价；首付分期按首付比例贷款，多为厂家金融贴息方案；定额贷款直接输入固定贷款额，首付 = 成交价 − 贷款额。两种贷款都按所选还款方式与计息方式测算月供；贷款返现在『车价构成』中填写，冲减成交价。" />
                      }
                      action={
                        <Segmented
                          className="ml-auto"
                          groupId="carpay-payment"
                          ariaLabel="付款方式"
                          value={form.paymentMode}
                          onChange={(paymentMode) => patch({ paymentMode })}
                          options={[
                            { value: 'full', label: '全款', icon: Banknote },
                            {
                              value: 'finance',
                              label: '首付分期',
                              icon: CreditCard,
                            },
                            {
                              value: 'mortgage',
                              label: '定额贷款',
                              icon: Landmark,
                            },
                          ]}
                        />
                      }
                    >
                      {calc.isLoan && (
                        <div className="panel-enter">
                          {form.paymentMode === 'finance' && (
                            <div className="py-1.5">
                              <LabelInput
                                id="downPct"
                                label="首付比例"
                                tip="首付占成交价的比例，其余部分为贷款本金。"
                                prefix={null}
                                suffix="%"
                                value={form.downPaymentPct}
                                controls={
                                  <ToggleGroup
                                    groupId="carpay-downpct"
                                    ariaLabel="首付比例快捷选项"
                                    value={form.downPaymentPct}
                                    onChange={(m) => patch({ downPaymentPct: m })}
                                    options={[
                                      { value: '0', label: '0%' },
                                      { value: '5', label: '5%' },
                                      { value: '20', label: '20%' },
                                      { value: '30', label: '30%' },
                                      { value: '40', label: '40%' },
                                      { value: '50', label: '50%' },
                                    ]}
                                  />
                                }
                                onChange={(v) => patch({ downPaymentPct: sanitizeMoney(v) })}
                                onBlur={() =>
                                  patch({
                                    downPaymentPct: String(
                                      clamp(Math.round(num(form.downPaymentPct) * 10) / 10, 0, 100),
                                    ),
                                  })
                                }
                              />
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                aria-label="首付比例滑块"
                                value={String(calc.pct)}
                                onChange={(e) => patch({ downPaymentPct: e.target.value })}
                                className="mt-1 h-7 w-full accent-emerald-600"
                              />
                            </div>
                          )}
                          {form.paymentMode === 'mortgage' && (
                            <div className="py-1.5">
                              <LabelInput
                                id="loanAmount"
                                label="定额贷款额"
                                tip="固定贷款本金，不超过成交价；首付 = 成交价 − 贷款额。「全额」按成交价贷满，首付为 0。"
                                value={form.loanAmount}
                                controls={
                                  <ToggleGroup
                                    groupId="carpay-loanamt"
                                    ariaLabel="贷款额度快捷选项"
                                    value={
                                      form.loanAmountMode === 'full' ? 'full' : form.loanAmount
                                    }
                                    onChange={(m) =>
                                      m === 'full'
                                        ? patch({
                                            loanAmountMode: 'full',
                                            loanAmount: String(calc.dealPrice),
                                          })
                                        : patch({
                                            loanAmountMode: 'manual',
                                            loanAmount: m,
                                          })
                                    }
                                    options={[
                                      { value: '50000', label: '5万' },
                                      { value: '80000', label: '8万' },
                                      { value: '100000', label: '10万' },
                                      { value: '150000', label: '15万' },
                                      { value: 'full', label: '全额' },
                                    ]}
                                  />
                                }
                                onChange={(v) =>
                                  patch({
                                    loanAmountMode: 'manual',
                                    loanAmount: sanitizeMoney(v),
                                  })
                                }
                                onBlur={() =>
                                  patch({
                                    loanAmount: String(
                                      clamp(num(form.loanAmount), 0, calc.dealPrice),
                                    ),
                                  })
                                }
                              />
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">期数</span>
                              <Tip text="贷款总期数（月），是月供、利息与贴息的基础参数。等额本息月供 = 本金 × 月利率 × (1 + 月利率)^期数 ÷ ((1 + 月利率)^期数 − 1)。" />
                            </div>
                            <ToggleGroup
                              groupId="carpay-months"
                              ariaLabel="贷款期数选项"
                              value={form.months}
                              onChange={(m) =>
                                patch({
                                  months: m,
                                  ...(form.earlyRepayMonth >= m ? { earlyRepayMonth: 0 } : {}),
                                })
                              }
                              options={MONTH_OPTIONS.map((m) => ({
                                value: m,
                                label: `${m}期`,
                              }))}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                                还款方式
                              </span>
                              <Tip
                                text={
                                  form.repayMode === 'equalPrincipal'
                                    ? '等额本金：每期还固定本金 + 剩余本金当期利息，首期月供最高、逐月递减，总利息少于等额本息。'
                                    : form.repayMode === 'bullet'
                                      ? '先息后本：每期只付利息，贷款到期一次性归还全部本金；前期压力小，到期需一次拿出全部本金。'
                                      : '等额本息：月供全程固定，前期还的利息多、本金少；固定利息模式下月供同样全程固定。'
                                }
                              />
                            </div>
                            <ToggleGroup
                              groupId="carpay-repay-mode"
                              ariaLabel="贷款还款方式选项"
                              value={form.repayMode}
                              onChange={(repayMode) => patch({ repayMode })}
                              options={[
                                { value: 'annuity', label: '等额本息' },
                                {
                                  value: 'equalPrincipal',
                                  label: '等额本金（递减）',
                                },
                                { value: 'bullet', label: '先息后本' },
                              ]}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                                计息方式
                              </span>
                              <Tip
                                text={
                                  form.interestMode === 'fixedFee'
                                    ? '固定利息：按经销商报价的一口价总利息按期数均摊，月供、提前结清与卖车结清共用同一口径。'
                                    : '年利率：按贷款年化利率计息，结合上方还款方式计算月供与利息。'
                                }
                              />
                            </div>
                            <ToggleGroup
                              groupId="carpay-interest-mode"
                              ariaLabel="贷款计息方式选项"
                              value={form.interestMode}
                              onChange={(interestMode) => patch({ interestMode })}
                              options={[
                                { value: 'rate', label: '年利率' },
                                { value: 'fixedFee', label: '固定利息' },
                              ]}
                            />
                          </div>

                          {form.interestMode === 'fixedFee' ? (
                            <div className="py-1.5">
                              <LabelInput
                                id="fixedInterest"
                                label="固定利息"
                                tip={
                                  form.fixedInterestUnit === 'total'
                                    ? '经销商报价的一口价全期总利息，按期数均摊进月供；一口价合同下月供恒为（本金+利息）÷期数，不受还款方式影响。提前结清时利息按已计息期数计提。'
                                    : form.fixedInterestUnit === 'monthly'
                                      ? '经销商报价的每月利息，按计息期数（总期数 − 免息期数）累加为全期总利息，按期数均摊进月供；一口价合同下不受还款方式影响。'
                                      : '经销商报价的每年利息，按计息期数折算为全期总利息；免息期不产生利息，不计入。一口价合同下不受还款方式影响，提前结清时利息按已计息期数计提。'
                                }
                                controls={
                                  <ToggleGroup
                                    groupId="carpay-fixed-interest-unit"
                                    ariaLabel="固定利息单位选项"
                                    value={form.fixedInterestUnit}
                                    onChange={(fixedInterestUnit) => patch({ fixedInterestUnit })}
                                    options={[
                                      { value: 'total', label: '总共' },
                                      { value: 'monthly', label: '每月' },
                                      { value: 'yearly', label: '每年' },
                                    ]}
                                  />
                                }
                                value={form.fixedInterest}
                                onChange={(v) => patch({ fixedInterest: sanitizeMoney(v) })}
                                onBlur={() =>
                                  patch({
                                    fixedInterest: String(Math.max(0, num(form.fixedInterest))),
                                  })
                                }
                              />
                              <p className="mt-1 px-1 text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                                全期利息{' '}
                                {fmtCNY(
                                  fixedInterestTotal(
                                    num(form.fixedInterest),
                                    form.fixedInterestUnit,
                                    calc.months,
                                    calc.freeMonths,
                                  ),
                                )}
                                ｜折算年化（单利）约 {fmtPct(calc.ratePct)}
                                （本金 {fmtCNY(calc.principal)}｜{calc.months} 期）
                              </p>
                            </div>
                          ) : (
                            <div className="py-1.5">
                              <LabelInput
                                id="annualRatePct"
                                label="年利率"
                                tip="贷款年化利率（单利）；0 表示全额贴息，月供为本金均摊。"
                                prefix={null}
                                suffix="%"
                                value={form.annualRatePct}
                                onChange={(v) => patch({ annualRatePct: sanitizeMoney(v) })}
                                onBlur={() =>
                                  patch({
                                    annualRatePct: String(Math.max(0, num(form.annualRatePct))),
                                  })
                                }
                              />
                            </div>
                          )}

                          <div className="py-1.5">
                            <LabelInput
                              id="stateInterestSubsidy"
                              label="财政贴息"
                              tip="财金〔2025〕80号（2025-09-01 至 2026-08-31）：贴息计算以 5 万元为基数上限，即便贷款 20 万、30 万，也只按 5 万元 × 年贴息 1% × 贷款年限计算，累计不超过 3000 元封顶；贴息随每期结息扣减（约 41.7 元/月），不改变月供，提前结清后贴息停发。「1%」自动按上述口径计算，也可手动填经销商承诺的贴息金额。"
                              value={form.stateInterestSubsidy}
                              controls={
                                <ToggleGroup
                                  groupId="carpay-state-subsidy"
                                  ariaLabel="财政贴息快捷选项"
                                  value={
                                    isPolicySubsidy &&
                                    stateSubsidyAmount(subsidyPaidMonths).amount > 0
                                      ? 'policy'
                                      : form.stateInterestSubsidy
                                  }
                                  onChange={(m) => {
                                    if (m === 'policy') {
                                      applyPolicySubsidy();
                                      return;
                                    }
                                    patchSubsidy(m === form.stateInterestSubsidy ? '' : m);
                                  }}
                                  options={[{ value: 'policy', label: '1%' }]}
                                />
                              }
                              onChange={patchSubsidy}
                            />
                          </div>

                          <Disclosure title="免息 / 提前还款">
                            <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm text-zinc-700 dark:text-zinc-300">
                                  免息期数
                                </span>
                                <Tip text="前 N 期不计息的贴息方案：月供全程等额，前 N 期只还本金，其余期数按年利率计息；如「5 年 2 年免息」为期数 60、免息 24，免息期数超过总期数时按全期免息计。" />
                              </div>
                              <ToggleGroup
                                groupId="carpay-free"
                                ariaLabel="免息期数选项"
                                value={form.freeMonths}
                                onChange={(freeMonths) => patch({ freeMonths })}
                                options={FREE_MONTH_OPTIONS.map((m) => ({
                                  value: m,
                                  label: m === 0 ? '不免息' : `${m}期`,
                                }))}
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm text-zinc-700 dark:text-zinc-300">
                                  提前还款
                                </span>
                                <Tip text="第 N 期期末一次性结清剩余本金并支付手续费，贷款终止；结清前利息按免息期数口径计算，所选期数须小于总期数。" />
                              </div>
                              <ToggleGroup
                                groupId="carpay-early"
                                ariaLabel="提前还款时点选项"
                                value={form.earlyRepayMonth}
                                onChange={(earlyRepayMonth) => patch({ earlyRepayMonth })}
                                options={EARLY_MONTH_OPTIONS.map((m) => ({
                                  value: m,
                                  label: m === 0 ? '不提前' : `${m}期`,
                                  disabled: m > 0 && m >= form.months,
                                }))}
                              />
                            </div>
                            {form.earlyRepayMonth > 0 && calc.earlyRepay && (
                              <div className="py-1.5">
                                <LabelInput
                                  id="earlyRepayFee"
                                  label="提前还款手续费"
                                  tip="结清时贷款机构收取的费用，常见为剩余本金的 2%–5% 或固定金额。"
                                  value={form.earlyRepayFee}
                                  onChange={(v) => setMoney('earlyRepayFee', v)}
                                />
                              </div>
                            )}
                          </Disclosure>

                          <div className="py-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-100/80 px-3 py-1 text-[13px] tabular-nums text-zinc-500 dark:bg-zinc-800/50 dark:text-zinc-400">
                              <span>
                                月供{' '}
                                {calc.repayMode === 'equalPrincipal'
                                  ? `${fmtCNY(calc.monthly)}起`
                                  : fmtCNY(calc.monthly)}
                                {' · '}
                                {calc.months} 期
                              </span>
                              {calc.freeMonths > 0 && <span>前 {calc.freeMonths} 期免息</span>}
                              {calc.earlyRepay && (
                                <span>
                                  第 {calc.earlySettleMonth} 期后结清 {fmtCNY(calc.settleAmount)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </FormSection>
                    <FormSection icon={ReceiptText} title="税费与保险">
                      <div className="py-1.5">
                        <LabelInput
                          id="purchaseTax"
                          label="购置税"
                          tip={`档位税率：全额 10%、减半 5%、免征 0；购置税 = 计税基数 ÷ 1.13 × 税率。2026-2027 年新能源乘用车（含插混/增程、纯电）默认减半，每辆减税上限 1.5 万元；免征档适用于 2025 年及以前购置。换电车型按不含电池价格计税；可手动改写，改写后框内按钮可恢复自动计算。${
                            form.vehicleType !== 'fuel' && form.taxRateMode === 'exempt'
                              ? ' 注意：当前新能源车选择了免征档，若为 2026 年及以后购置，请切换为减半。'
                              : ''
                          }`}
                          badge={taxManualBadge}
                          controls={taxRateChips}
                          after={
                            form.purchaseTaxManual !== null ? (
                              <button
                                type="button"
                                aria-label="恢复自动计算购置税"
                                title="恢复自动计算"
                                onClick={() => patch({ purchaseTaxManual: null })}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-emerald-600 dark:hover:bg-zinc-800 dark:hover:text-emerald-400 sm:h-7 sm:w-7"
                              >
                                <RotateCcw size={13} strokeWidth={2} aria-hidden />
                              </button>
                            ) : undefined
                          }
                          value={form.purchaseTaxManual ?? String(calc.taxAuto)}
                          onChange={(v) => setMoney('purchaseTaxManual', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="vehicleVesselTax"
                          label="车船税"
                          tip="随交强险由保险公司代收，按排量分档、各省标准不同（年税额）：1.0L 以下 60–360 元，1.0–1.6L 300–540 元，1.6–2.0L 约 420 元，2.0–2.5L 约 720 元，2.5–3.0L 约 1800 元；纯电动乘用车免征，插电混动按排量计征。"
                          value={form.vehicleVesselTax}
                          controls={
                            <ToggleGroup
                              groupId="carpay-vesseltax"
                              ariaLabel="车船税快捷选项"
                              value={num(form.vehicleVesselTax) === 0 ? 'exempt' : 'charged'}
                              onChange={toggleVesselTaxExempt}
                              options={[
                                {
                                  value: 'exempt' as 'exempt' | 'charged',
                                  label: '免征',
                                },
                              ]}
                            />
                          }
                          onChange={(v) => setMoney('vehicleVesselTax', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="compulsoryInsurance"
                          label="交强险"
                          tip="家用 6 座以下首年 950 元，6 座及以上 1100 元；仅计首年，以实际保单为准。"
                          value={form.compulsoryInsurance}
                          onChange={(v) => setMoney('compulsoryInsurance', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="commercialInsurance"
                          label="商业险"
                          tip="车损险、第三者责任险等首年保费，仅计首年，以保险公司报价为准。"
                          value={form.commercialInsurance}
                          onChange={(v) => setMoney('commercialInsurance', v)}
                        />
                      </div>
                    </FormSection>
                    <FormSection icon={Wallet} title="其他杂费">
                      <div className="py-1.5">
                        <LabelInput
                          id="plateFee"
                          label="上牌费"
                          tip="车管所工本费约 125 元（号牌 100、行驶证 10、登记证书 10、临牌 5），自办另加拓印拍照 50–100 元；4S 代办通常 500–2000 元；沪牌等指标竞价成本另计。"
                          value={form.plateFee}
                          onChange={(v) => setMoney('plateFee', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="serviceFee"
                          label="服务费"
                          tip="经销商收取的出库费、PDI 检测费、金融手续费、GPS 费（800–2000 元，多可协商免除）与抵押登记费等；续保押金可退，不计入成本。"
                          value={form.serviceFee}
                          onChange={(v) => setMoney('serviceFee', v)}
                        />
                      </div>
                    </FormSection>
                    <FormSection
                      icon={BadgePercent}
                      title="政策补贴与门店服务（不计税）"
                      action={
                        <span className="text-[13px] text-zinc-400 dark:text-zinc-500">
                          报废 / 置换 / 首购每年限享其一
                        </span>
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">享受政策</span>
                          <Tip text="报废更新、置换更新与名下无车首购（购新）补贴每年限享其一。选择后只填写对应那一项，其余按 0 计；都不符合则选「无」。" />
                        </div>
                        <ToggleGroup
                          groupId="carpay-oldcar"
                          ariaLabel="享受政策方式"
                          value={form.oldCarMode}
                          onChange={(oldCarMode) => patch({ oldCarMode })}
                          options={[
                            { value: 'none' as const, label: '无' },
                            { value: 'tradeIn' as const, label: '置换' },
                            { value: 'scrap' as const, label: '报废' },
                            { value: 'firstBuy' as const, label: '首购' },
                          ]}
                        />
                      </div>
                      {form.oldCarMode === 'tradeIn' && (
                        <div className="py-1.5">
                          <LabelInput
                            id="tradeInSubsidy"
                            label="置换补贴"
                            tip="旧车置换作价，直接抵扣落地总价，不计税；右侧比例按 2026 年以旧换新政策、以开票价（价税合计）为基数计算：新能源 8%、燃油 6%，分别封顶 1.5 万元与 1.3 万元。"
                            value={form.tradeInSubsidy}
                            controls={
                              <ToggleGroup
                                groupId="carpay-tradein"
                                ariaLabel="置换补贴快捷选项"
                                value={
                                  form.tradeInMode === 'policy' ? 'policy' : form.tradeInSubsidy
                                }
                                onChange={(m) => {
                                  if (m !== 'policy') {
                                    patch({
                                      tradeInMode: 'manual',
                                      tradeInSubsidy: m === form.tradeInSubsidy ? '' : m,
                                    });
                                    return;
                                  }
                                  if (form.tradeInMode === 'policy') {
                                    patch({
                                      tradeInMode: 'manual',
                                      tradeInSubsidy: '',
                                    });
                                    return;
                                  }
                                  patch({
                                    tradeInMode: 'policy',
                                    tradeInSubsidy: String(
                                      policySubsidy('tradeIn', form.vehicleType, calc.taxBase)
                                        .amount,
                                    ),
                                  });
                                }}
                                options={[
                                  {
                                    value: 'policy',
                                    label: `${form.vehicleType === 'fuel' ? 6 : 8}%`,
                                  },
                                ]}
                              />
                            }
                            onChange={(v) =>
                              patch({
                                tradeInMode: 'manual',
                                tradeInSubsidy: sanitizeMoney(v),
                              })
                            }
                          />
                        </div>
                      )}
                      {form.oldCarMode === 'scrap' && (
                        <div className="py-1.5">
                          <LabelInput
                            id="scrapSubsidy"
                            label="报废补贴"
                            tip="旧车报废更新补贴，直接抵扣落地总价，不计税；右侧比例按 2026 年国家统一标准、以开票价（价税合计）为基数计算：新能源 12% 封顶 2 万元，燃油 10% 封顶 1.5 万元。"
                            value={form.scrapSubsidy}
                            controls={
                              <ToggleGroup
                                groupId="carpay-scrap"
                                ariaLabel="报废补贴快捷选项"
                                value={form.scrapMode === 'policy' ? 'policy' : form.scrapSubsidy}
                                onChange={(m) => {
                                  if (m !== 'policy') {
                                    patch({
                                      scrapMode: 'manual',
                                      scrapSubsidy: m === form.scrapSubsidy ? '' : m,
                                    });
                                    return;
                                  }
                                  if (form.scrapMode === 'policy') {
                                    patch({
                                      scrapMode: 'manual',
                                      scrapSubsidy: '',
                                    });
                                    return;
                                  }
                                  patch({
                                    scrapMode: 'policy',
                                    scrapSubsidy: String(
                                      policySubsidy('scrap', form.vehicleType, calc.taxBase).amount,
                                    ),
                                  });
                                }}
                                options={[
                                  {
                                    value: 'policy',
                                    label: `${form.vehicleType === 'fuel' ? 10 : 12}%`,
                                  },
                                ]}
                              />
                            }
                            onChange={(v) =>
                              patch({
                                scrapMode: 'manual',
                                scrapSubsidy: sanitizeMoney(v),
                              })
                            }
                          />
                        </div>
                      )}
                      {form.oldCarMode === 'firstBuy' && (
                        <div className="py-1.5">
                          <LabelInput
                            id="firstBuySubsidy"
                            label="首购补贴"
                            tip="名下无车首购的购新补贴，直接抵扣落地总价，不计税；无全国统一标准，右侧比例按开票价（价税合计）计算，取地方常见水平：新能源 3% 封顶 7000 元，燃油 2% 封顶 6000 元，以当地政策为准。"
                            value={form.firstBuySubsidy}
                            controls={
                              <ToggleGroup
                                groupId="carpay-firstbuy"
                                ariaLabel="首购补贴快捷选项"
                                value={
                                  form.firstBuyMode === 'policy' ? 'policy' : form.firstBuySubsidy
                                }
                                onChange={() =>
                                  form.firstBuyMode === 'policy'
                                    ? patch({
                                        firstBuyMode: 'manual',
                                        firstBuySubsidy: '',
                                      })
                                    : patch({
                                        firstBuyMode: 'policy',
                                        firstBuySubsidy: String(
                                          firstBuyAmount(form.vehicleType, calc.taxBase),
                                        ),
                                      })
                                }
                                options={[
                                  {
                                    value: 'policy',
                                    label: `${firstBuyRate(form.vehicleType)}%`,
                                  },
                                ]}
                              />
                            }
                            onChange={(v) =>
                              patch({
                                firstBuyMode: 'manual',
                                firstBuySubsidy: sanitizeMoney(v),
                              })
                            }
                          />
                        </div>
                      )}
                      <div className="py-1.5">
                        <LabelInput
                          id="insuranceSubsidy"
                          label="保险补贴"
                          tip="厂家或经销商赠送首年保险、返还保费等，直接抵扣落地总价，不计税；保险栏仍按保单原价填写，4S 店赠险多在 2000–8000 元。"
                          value={form.insuranceSubsidy}
                          controls={
                            <ToggleGroup
                              groupId="carpay-ins"
                              ariaLabel="保险补贴快捷选项"
                              value={form.insuranceSubsidy}
                              onChange={(m) =>
                                setMoney('insuranceSubsidy', m === form.insuranceSubsidy ? '' : m)
                              }
                              options={[
                                { value: '950', label: '¥950' },
                                { value: '2000', label: '¥2000' },
                                { value: '4000', label: '¥4000' },
                              ]}
                            />
                          }
                          onChange={(v) => setMoney('insuranceSubsidy', v)}
                        />
                      </div>
                      <div className="py-1.5">
                        <LabelInput
                          id="otherDiscount"
                          label="其他优惠"
                          tip="经销商赠送保养、装潢、加油卡、现金红包等其他优惠合计，直接在落地总价中减掉，不计税、不冲减成交价。"
                          value={form.otherDiscount}
                          onChange={(v) => setMoney('otherDiscount', v)}
                        />
                      </div>
                      {calc.subsNonLoan > calc.dealPrice && (
                        <p className="pt-2 text-[13px] leading-relaxed text-amber-600 dark:text-amber-400">
                          补贴合计已超过成交价，落地总价会为负，请核对金额。
                        </p>
                      )}
                    </FormSection>
                  </div>
                </form>

                <aside
                  ref={summaryAsideRef}
                  className="self-start lg:sticky"
                  style={{ top: summaryStickyTop }}
                >
                  <div
                    ref={summaryRef}
                    className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    {/* 车型、构成与明细按文档流完整展开，落地总价位于卡片末尾 */}
                    <div className="px-12 pt-4 pb-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <Car
                            size={15}
                            strokeWidth={2}
                            aria-hidden
                            className="shrink-0 text-zinc-400"
                          />
                          <span className="truncate text-[15px] font-semibold">
                            {form.modelName.trim() || '未命名车辆'}
                          </span>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 px-2 py-0.5 text-[13px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                          {form.vehicleType === 'fuel' ? (
                            <Fuel size={11} strokeWidth={2} aria-hidden />
                          ) : form.vehicleType === 'phev' ? (
                            <PlugZap size={11} strokeWidth={2} aria-hidden />
                          ) : (
                            <Zap size={11} strokeWidth={2} aria-hidden />
                          )}
                          {VEHICLE_LABEL[form.vehicleType]}
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-zinc-100 px-5 pb-3 dark:border-zinc-800/70">
                      <div className="pb-1">
                        <CompositionBar parts={barParts} />
                      </div>

                      <SummaryGroup icon={Banknote} title="车价构成">
                        <SummaryRow
                          label="裸车原价"
                          tip="厂商指导裸车原价，不含选装与税费。"
                          value={fmtCNY(num(form.msrp))}
                        />
                        {num(form.optionsFee) > 0 && (
                          <SummaryRow
                            label="选装包"
                            tip="计入成交价；可在计税口径中选择是否计入开票价。"
                            value={fmtCNY(num(form.optionsFee), true)}
                            tone="plus"
                          />
                        )}
                        {num(form.officialDiscount) > 0 && (
                          <SummaryRow
                            label="官方优惠"
                            tip="厂家直降，冲减成交价；是否同时冲减开票价见计税口径。"
                            value={deductCNY(num(form.officialDiscount))}
                            tone="minus"
                          />
                        )}
                        {num(form.dealerDiscount) > 0 && (
                          <SummaryRow
                            label="门店优惠"
                            tip="经销商让利，冲减成交价；是否同时冲减开票价见计税口径。"
                            value={deductCNY(num(form.dealerDiscount))}
                            tone="minus"
                          />
                        )}
                        {calc.isLoan && calc.rebate > 0 && (
                          <SummaryRow
                            label="贷款返现"
                            tip="贷款渠道返还的佣金，冲减成交价；是否同时冲减开票价见计税口径。"
                            value={deductCNY(calc.rebate)}
                            tone="minus"
                          />
                        )}
                        <SummaryRow
                          label="成交价"
                          tip="裸车原价 + 选装包 − 官方优惠 − 门店优惠 − 贷款返现，是首付、月供与卖车残值的计算基数。"
                          value={fmtCNY(calc.dealPrice)}
                          tone="strong"
                          divider
                          emphasis
                        />
                        <SummaryRow
                          label="开票价"
                          tip="开票价（价税合计）只用于购置税与以旧换新补贴；首付、月供与残值按成交价。可在『车价构成』里手动选择哪些项目进入开票价。"
                          value={fmtCNY(calc.taxBase)}
                          tone="muted"
                          badge={
                            calc.taxBase !== calc.dealPrice ? (
                              <Badge tone="amber">已按口径</Badge>
                            ) : undefined
                          }
                        />
                      </SummaryGroup>

                      <SummaryGroup icon={ReceiptText} title="税费与保险">
                        <SummaryRow
                          label="购置税"
                          badge={
                            <span className="flex items-center gap-1">
                              {form.taxRateMode !== 'full' && (
                                <Badge>{form.taxRateMode === 'half' ? '减半' : '免征'}</Badge>
                              )}
                              {taxManualBadge}
                            </span>
                          }
                          tip="按当前档位（全额 10% / 减半 5% / 免征 0）自动估算，减半已含 1.5 万元减税上限，可手动改写。"
                          value={
                            form.taxRateMode === 'exempt' && form.purchaseTaxManual === null
                              ? '免征'
                              : fmtCNY(calc.purchaseTax)
                          }
                          tone={
                            form.taxRateMode === 'exempt' && form.purchaseTaxManual === null
                              ? 'minus'
                              : 'base'
                          }
                        />
                        <SummaryRow
                          label="车船税"
                          tip="随交强险代收，按排量分档、各省不同；纯电动免征，插混按排量计征。"
                          value={
                            form.vehicleType === 'nev' && calc.vessel === 0
                              ? '免征'
                              : fmtCNY(calc.vessel)
                          }
                          tone={calc.vessel === 0 ? 'minus' : 'base'}
                        />
                        <SummaryRow
                          label="交强险"
                          tip="首年保费，家用 6 座以下常见 950 元。"
                          value={fmtCNY(calc.compulsory)}
                        />
                        <SummaryRow
                          label="商业险"
                          tip="车损、三者等首年保费估算值。"
                          value={fmtCNY(calc.commercial)}
                        />
                      </SummaryGroup>

                      <SummaryGroup icon={Wallet} title="其他杂费">
                        <SummaryRow
                          label="上牌费"
                          tip="车管所上牌及工本费用。"
                          value={fmtCNY(calc.plate)}
                        />
                        <SummaryRow
                          label="服务费"
                          tip="出库、PDI、金融手续费等。"
                          value={fmtCNY(calc.service)}
                        />
                      </SummaryGroup>

                      {calc.isLoan && (
                        <SummaryGroup
                          icon={CreditCard}
                          title="贷款方案"
                          headerClassName="px-1"
                          meta={
                            <span className="block whitespace-nowrap text-[13px] leading-snug tabular-nums text-zinc-600 dark:text-zinc-300">
                              贷款 {loanMetaAmount} · {calc.months} 期 ·{' '}
                              {REPAY_LABEL[form.repayMode]}
                            </span>
                          }
                        >
                          {form.interestMode === 'fixedFee' ? (
                            <SummaryRow
                              label="固定利息"
                              badge={<Badge>≈ {fmtPct(calc.ratePct)}/年</Badge>}
                              tip="按经销商一口价利息计息；括号内为费用折算的单利年化。月/年报价已按计息期数折算为全期总利息。"
                              value={fmtCNY(
                                fixedInterestTotal(
                                  num(form.fixedInterest),
                                  form.fixedInterestUnit,
                                  calc.months,
                                  calc.freeMonths,
                                ),
                              )}
                            />
                          ) : (
                            <SummaryRow
                              label="年利率"
                              tip="贷款年化利率（单利），0 表示全额贴息。"
                              value={fmtPct(calc.ratePct)}
                            />
                          )}
                          {calc.freeMonths > 0 && (
                            <SummaryRow
                              label="免息期数"
                              tip={
                                calc.earlyRepay
                                  ? '前 N 期只还本金、不计息。'
                                  : '前 N 期只还本金、不计息，其余期数按年利率计息，月供全程等额。'
                              }
                              value={`前 ${calc.freeMonths} 期`}
                            />
                          )}
                          <SummaryRow
                            label={`月供 × ${paidMonths} 期`}
                            tip={
                              calc.repayMode === 'equalPrincipal'
                                ? `等额本金：每期还固定本金 + 剩余本金利息，首期 ${fmtCNY(calc.monthly)}，逐月递减至末期 ${fmtCNY(calc.lastMonthly)}。`
                                : calc.repayMode === 'bullet'
                                  ? `先息后本：每期付息 ${fmtCNY(calc.monthly)}，末期一次性归还本金 ${fmtCNY(calc.principal)}。`
                                  : calc.freeMonths > 0
                                    ? `等额本息月供，前 ${calc.freeMonths} 期免息，其余期数按${form.interestMode === 'fixedFee' ? `折算年化约 ${fmtPct(calc.ratePct)}` : `年利率 ${fmtPct(calc.ratePct)}`}计息。`
                                    : '等额本息月供，利率为 0 时为本金均摊。'
                            }
                            value={
                              calc.repayMode === 'equalPrincipal'
                                ? `${fmtCNY(calc.monthly)} → ${fmtCNY(calc.lastMonthly)}`
                                : fmtCNY(calc.monthly)
                            }
                            tone="strong"
                          />
                          {calc.earlyRepay && (
                            <SummaryRow
                              label={`第 ${calc.earlySettleMonth} 期结清`}
                              tip="第 N 期期末结清剩余本金，贷款终止；结清前利息按免息期数口径计算。"
                              value={fmtCNY(calc.settleAmount)}
                              tone="strong"
                            />
                          )}
                          {calc.repayMode === 'bullet' && !calc.earlyRepay && (
                            <SummaryRow
                              label="到期还本"
                              tip="先息后本：贷款到期一次性归还全部本金。"
                              value={fmtCNY(calc.principal)}
                              tone="strong"
                            />
                          )}
                          <SummaryRow
                            label="还款总额"
                            tip={
                              calc.earlyRepay
                                ? `月供 × ${calc.earlySettleMonth} 期 + 结清余额。`
                                : '月供 × 期数。'
                            }
                            value={fmtCNY(calc.totalRepay)}
                          />
                          {calc.earlyFee > 0 && (
                            <SummaryRow
                              label="提前还款手续费"
                              tip="提前结清费用，计入落地总价。"
                              value={fmtCNY(calc.earlyFee, true)}
                              tone="plus"
                            />
                          )}
                          <SummaryRow
                            label="利息总额"
                            tip={
                              calc.earlyRepay
                                ? '贴息前、结清前实际产生的利息，计入落地总价。'
                                : '贴息前利息 = 还款总额 − 贷款本金，计入落地总价。'
                            }
                            value={fmtCNY(calc.interest)}
                            tone="strong"
                          />
                          {calc.stateSubsidy > 0 && (
                            <SummaryRow
                              label="财政贴息"
                              tip="财金〔2025〕80号：贴息基数上限 5 万元 × 年贴息 1% × 贷款年限，累计封顶 3000 元；随每期结息扣减、不改变月供，提前结清后贴息停发（按实际还款期数折算）。已计入融资成本，不在补贴合计中重复计算。"
                              value={deductCNY(calc.stateSubsidy)}
                              tone="minus"
                            />
                          )}
                          <SummaryRow
                            label="融资成本"
                            tip="贷款带来的额外成本 = 利息总额 + 提前还款手续费 − 财政贴息；不含车价、税费、保险与杂费。"
                            value={fmtCNY(calc.financeCost)}
                            tone="strong"
                            divider
                          />
                        </SummaryGroup>
                      )}

                      <SummaryGroup icon={BadgePercent} title="补贴与优惠（不计税）">
                        {form.oldCarMode === 'tradeIn' && (
                          <SummaryRow
                            label="置换补贴"
                            tip={
                              form.tradeInMode === 'policy'
                                ? `${policySubsidy('tradeIn', form.vehicleType, calc.taxBase).label}，直接抵扣落地总价。`
                                : '直接抵扣落地总价，不计税。'
                            }
                            badge={
                              form.tradeInMode === 'policy' ? (
                                <Badge tone="emerald">2026 政策</Badge>
                              ) : undefined
                            }
                            value={deductCNY(calc.tradeIn)}
                            tone={calc.tradeIn > 0 ? 'minus' : 'muted'}
                          />
                        )}
                        {form.oldCarMode === 'scrap' && (
                          <SummaryRow
                            label="报废补贴"
                            tip={
                              form.scrapMode === 'policy'
                                ? `${policySubsidy('scrap', form.vehicleType, calc.taxBase).label}，直接抵扣落地总价。`
                                : '直接抵扣落地总价，不计税。'
                            }
                            badge={
                              form.scrapMode === 'policy' ? (
                                <Badge tone="emerald">2026 政策</Badge>
                              ) : undefined
                            }
                            value={deductCNY(calc.scrap)}
                            tone={calc.scrap > 0 ? 'minus' : 'muted'}
                          />
                        )}
                        {form.oldCarMode === 'firstBuy' && (
                          <SummaryRow
                            label="首购补贴"
                            tip="名下无车首购的购新补贴，无全国统一标准；比例按地方常见水平估算，以当地政策为准。"
                            badge={<Badge tone="amber">参考值</Badge>}
                            value={deductCNY(calc.firstBuy)}
                            tone={calc.firstBuy > 0 ? 'minus' : 'muted'}
                          />
                        )}
                        {calc.insuranceSubsidy > 0 && (
                          <SummaryRow
                            label="保险补贴"
                            tip="厂家或经销商赠送、返还的首年保费，直接抵扣落地总价，不计税。"
                            value={deductCNY(calc.insuranceSubsidy)}
                            tone="minus"
                          />
                        )}
                        {calc.otherDiscount > 0 && (
                          <SummaryRow
                            label="其他优惠"
                            tip="赠送保养、装潢、加油卡等其他优惠合计，直接抵扣落地总价，不计税。"
                            value={deductCNY(calc.otherDiscount)}
                            tone="minus"
                          />
                        )}
                        {!hasSubsidyRow && (
                          <p className="text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                            未填写补贴与优惠。
                          </p>
                        )}
                        {calc.subsNonLoan > 0 && (
                          <SummaryRow
                            label="补贴合计"
                            tip="置换 / 报废 / 首购、保险补贴与其他优惠之和，直接抵扣落地总价。"
                            value={deductCNY(calc.subsNonLoan)}
                            tone="minus"
                            divider
                            emphasis
                          />
                        )}
                      </SummaryGroup>
                    </div>

                    <div className="mx-3 mb-3 rounded-2xl bg-zinc-900 px-4 py-3.5 text-white dark:bg-zinc-100 dark:text-zinc-900">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-2">
                        <AnimatedAmount value={calc.total} size="lg" />
                        <span className="text-[13px] text-zinc-400 dark:text-zinc-500">
                          落地总价
                        </span>
                      </div>
                      {calc.total > 0 && (
                        <div className="mt-1.5 px-2 text-[14px] leading-relaxed tracking-wide text-zinc-400 dark:text-zinc-500">
                          {toCNUpper(calc.total)}
                        </div>
                      )}
                      {calc.isLoan && (
                        <div className="mt-3 border-t border-white/10 pt-2.5 dark:border-zinc-900/10">
                          <div className="no-scrollbar flex flex-nowrap items-baseline justify-between gap-1.5 overflow-x-auto whitespace-nowrap text-[13px] tabular-nums">
                            <span>
                              <span className="text-zinc-400 dark:text-zinc-500">首付</span>{' '}
                              <span className="font-semibold">{fmtCNY(calc.down)}</span>
                            </span>
                            <span>
                              <span className="text-zinc-400 dark:text-zinc-500">月供</span>{' '}
                              <span className="font-semibold">{fmtCNY(calc.monthly)}</span>
                              <span className="text-zinc-400 dark:text-zinc-500">
                                ×{paidMonths}
                              </span>
                            </span>
                            <span>
                              <span className="text-zinc-400 dark:text-zinc-500">
                                {heroThird.label}
                              </span>{' '}
                              <span className="font-semibold">{fmtCNY(heroThird.value)}</span>
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mx-3 mb-3 rounded-xl bg-zinc-50 px-3 py-2 text-[13px] leading-relaxed text-zinc-500 dark:bg-zinc-800/40 dark:text-zinc-400">
                      <p>
                        {mergedNote}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 text-sm font-medium text-white transition-colors hover:bg-zinc-700 sm:h-10 sm:text-[15px] dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                    >
                      {copied ? (
                        <>
                          <Check
                            size={14}
                            strokeWidth={2}
                            aria-hidden
                            className="text-emerald-500 dark:text-emerald-600"
                          />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy size={14} strokeWidth={2} aria-hidden />
                          复制明细
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleExport}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 sm:h-10 sm:text-[15px] dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                    >
                      <Download size={14} strokeWidth={2} aria-hidden />
                      导出 txt
                    </button>
                    <button
                      type="button"
                      onClick={handleExportImage}
                      disabled={exportingImg}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 sm:h-10 sm:text-[15px] dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                    >
                      <ImageIcon size={14} strokeWidth={2} aria-hidden />
                      {exportingImg ? '生成中' : '导出图片'}
                    </button>
                    <button
                      type="button"
                      onClick={handleShare}
                      disabled={shareBusy}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 sm:h-10 sm:text-[15px] dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
                    >
                      {shareBusy ? (
                        <>
                          <Share2 size={14} strokeWidth={2} aria-hidden />
                          生成中
                        </>
                      ) : shareCopied ? (
                        <>
                          <Check
                            size={14}
                            strokeWidth={2}
                            aria-hidden
                            className="text-emerald-500 dark:text-emerald-600"
                          />
                          已复制
                        </>
                      ) : (
                        <>
                          <Share2 size={14} strokeWidth={2} aria-hidden />
                          分享
                        </>
                      )}
                    </button>
                  </div>
                </aside>
              </div>
            ) : tab === 'own' ? (
              <OwnCostPanel
                form={ownForm}
                calc={ownCalc}
                patch={patchOwn}
                reset={resetOwn}
                buyForm={form}
                buyCalc={calc}
                dark={dark}
                summaryRef={ownSummaryRef}
              />
            ) : (
              <SellPanel
                form={sellForm}
                calc={sellCalc}
                patch={patchSell}
                reset={resetSell}
                buyForm={form}
                ownForm={ownForm}
                dark={dark}
                summaryRef={sellSummaryRef}
              />
            )}
          </div>
        </main>

        <section className="mt-6 rounded-2xl border border-zinc-200 bg-white px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="shrink-0 text-[15px] font-medium text-zinc-700 dark:text-zinc-300">
              部分计算依据
            </span>
            {(tab === 'buy' ? POLICY_SOURCES : tab === 'own' ? OWN_SOURCES : SELL_SOURCES).map(
              (s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[15px] text-zinc-500 underline decoration-zinc-300 underline-offset-2 transition-colors hover:text-zinc-800 dark:text-zinc-400 dark:decoration-zinc-600 dark:hover:text-zinc-200"
                >
                  {s.label}
                </a>
              ),
            )}
          </div>
        </section>

        <footer className="mt-6 flex flex-col items-center gap-1.5 pb-24 text-center lg:pb-5">
          <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-zinc-400 dark:text-zinc-500">
            <ShieldCheck size={13} strokeWidth={2} aria-hidden />
            数据仅保存在本地浏览器localStorage，不上传任何服务器
          </p>
          <p className="text-sm text-zinc-300 dark:text-zinc-600">CarPay v0.3.0</p>
        </footer>
      </div>

      {/* 移动端仅保留用车成本 / 卖车损益的快捷总价条；购车总价已在汇总卡底部 */}
      {tab !== 'buy' && (
        <div
          className={`fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur transition-transform duration-200 dark:border-zinc-800 dark:bg-zinc-950/95 lg:hidden ${
            kbOpen ? 'translate-y-full' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            aria-label={tab === 'own' ? '查看月均用车成本明细' : '查看全周期净支出明细'}
            onClick={() =>
              (tab === 'own' ? ownSummaryRef : sellSummaryRef).current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              })
            }
            className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4"
          >
            <span className="flex min-w-0 flex-col items-start leading-tight">
              <span className="text-xs text-zinc-400 dark:text-zinc-500">
                {tab === 'own'
                  ? `月均用车成本（${ownCalc.years} 年）`
                  : `全周期净支出（第 ${sellCalc.sellYear} 年${sellCalc.sellMonth === 12 ? '年末' : ` ${sellCalc.sellMonth} 月`}卖出）`}
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-50">
                {tab === 'sell' && sellCalc.manualMissing ? (
                  <span className="text-sm opacity-70">待填写卖价</span>
                ) : (
                  <AnimatedAmount value={tab === 'own' ? ownCalc.monthlyAvg : sellCalc.fullNet} />
                )}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-0.5 text-[13px] text-zinc-400 dark:text-zinc-500">
              查看明细
              <ChevronUp size={14} strokeWidth={2} aria-hidden />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
