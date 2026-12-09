const LICENSE_API_URL =
  "https://script.google.com/macros/s/AKfycbw3mlBA3hpE5HzlDWO4Xy1mVA4sdeR0pO8bAhhvYMQz6zxFXJWoMziHw0wJh--K4YgC/exec";

document.addEventListener("DOMContentLoaded", async () => {
  const licenseView = document.getElementById("licenseView");
  const appView = document.getElementById("appView");

  const stored = await chrome.storage.local.get(["isActivated", "deviceId"]);
  let deviceId = stored.deviceId;
  if (!deviceId) {
    deviceId = "DEV-" + crypto.randomUUID();
    await chrome.storage.local.set({ deviceId });
  }

  if (stored.isActivated) {
    licenseView.classList.add("hidden");
    appView.classList.remove("hidden");
  }

  document.getElementById("activateBtn").addEventListener("click", async () => {
    const key = document.getElementById("licenseInput").value.trim();
    const btn = document.getElementById("activateBtn");
    const statusEl = document.getElementById("licenseStatus");

    if (!key) {
      statusEl.innerText = "Masukkan email pembelian terlebih dahulu.";
      statusEl.classList.add("error-text");
      return;
    }

    btn.disabled = true;
    statusEl.classList.remove("error-text");
    statusEl.innerText = "Memverifikasi lisensi...";

    try {
      const response = await fetch(
        `${LICENSE_API_URL}?key=${encodeURIComponent(key)}&deviceId=${encodeURIComponent(deviceId)}`,
        {
          method: "GET",
          redirect: "follow",
        },
      );
      const result = await response.json();

      if (result.valid) {
        await chrome.storage.local.set({ isActivated: true, licenseKey: key });
        licenseView.classList.add("hidden");
        appView.classList.remove("hidden");
      } else {
        statusEl.innerText = result.message || "Lisensi tidak valid.";
        statusEl.classList.add("error-text");
      }
    } catch (err) {
      statusEl.innerText =
        "Gagal terhubung ke server aktivasi. Cek koneksi internet kamu.";
      statusEl.classList.add("error-text");
    } finally {
      btn.disabled = false;
    }
  });
});

document.getElementById("scrapeBtn").addEventListener("click", async () => {
  const btn = document.getElementById("scrapeBtn");
  const status = document.getElementById("status");
  const targetCount = parseInt(
    document.getElementById("targetCount").value,
    10,
  );

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  const isTokped = tab.url && tab.url.includes("tokopedia.com");
  const isShopee = tab.url && tab.url.includes("shopee.co.id");

  if (!isTokped && !isShopee) {
    status.innerText =
      "Error: Buka halaman pencarian atau toko di Tokopedia / Shopee dulu ya!";
    return;
  }

  btn.disabled = true;
  const platformName = isShopee ? "Shopee" : "Tokopedia";
  status.innerText =
    targetCount > 0
      ? `[${platformName}] Mengumpulkan hingga ${targetCount} produk (jangan tutup popup)...`
      : `[${platformName}] Mengambil data produk di layar...`;

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeMarketplacePage,
      args: [targetCount],
    });

    const response = results[0]?.result;

    if (!response || !response.items || response.items.length === 0) {
      status.innerText = `Produk ${platformName} nggak ketemu. Pastikan sudah login & berada di halaman hasil pencarian/toko.`;
      btn.disabled = false;
      return;
    }

    exportToExcel(response);
    status.innerText = `Sukses! ${response.items.length} produk ${response.platform} (${response.sourceLabel}) berhasil di-export.`;
  } catch (err) {
    status.innerText = "Terjadi kesalahan. Coba refresh halaman lalu ulangi.";
  } finally {
    btn.disabled = false;
  }
});

async function scrapeMarketplacePage(targetCount) {
  const hostname = window.location.hostname;
  const isShopee = hostname.includes("shopee.co.id");
  const platform = isShopee ? "Shopee" : "Tokopedia";
  const urlObj = new URL(window.location.href);

  // Deteksi Mode Pencarian vs Spy Toko Kompetitor
  let mode = "Pencarian Kata Kunci";
  let sourceName = `Katalog_${platform}`;

  if (isShopee) {
    const keywordParam = urlObj.searchParams.get("keyword");
    const pathParts = urlObj.pathname.split("/").filter(Boolean);
    if (keywordParam) {
      mode = "Pencarian Kata Kunci";
      sourceName = keywordParam;
    } else if (
      pathParts.length >= 1 &&
      !["search", "mall", "flash_sale", "cart", "buyer"].includes(pathParts[0])
    ) {
      mode = "Spy Toko Kompetitor";
      const shopHeading = document.querySelector("h1");
      sourceName =
        shopHeading && shopHeading.innerText.trim().length > 1
          ? shopHeading.innerText.trim()
          : pathParts[0];
    }
  } else {
    const queryParam = urlObj.searchParams.get("q");
    const pathParts = urlObj.pathname.split("/").filter(Boolean);
    if (queryParam) {
      mode = "Pencarian Kata Kunci";
      sourceName = queryParam;
    } else if (
      pathParts.length >= 1 &&
      !["search", "p", "discovery", "find", "cart", "promo"].includes(
        pathParts[0],
      )
    ) {
      mode = "Spy Toko Kompetitor";
      const shopHeading = document.querySelector("h1");
      sourceName =
        shopHeading && shopHeading.innerText.trim().length > 1
          ? shopHeading.innerText.trim()
          : pathParts[0];
    }
  }

  const parseSold = (txt) => {
    const lower = txt.toLowerCase();
    const match = lower.match(/([0-9]+[.,]?[0-9]*)/);
    if (!match) return 0;
    let num = parseFloat(match[1].replace(",", "."));
    if (lower.includes("rb") || lower.includes("k")) num *= 1000;
    return Math.round(num);
  };

  // --- PARSER KHUSUS SHOPEE ---
  const extractShopeeItems = () => {
    const collected = [];
    const seenLinks = new Set();

    // URL produk Shopee selalu mengandung pola -i.<shopId>.<itemId>
    const productLinks = document.querySelectorAll('a[href*="-i."]');

    productLinks.forEach((linkEl) => {
      const fullHref = linkEl.href;
      const rawUrl = fullHref.split("?")[0];
      if (!/-i\.\d+\.\d+/.test(rawUrl) || seenLinks.has(rawUrl)) return;

      const card = linkEl.closest('li, [data-sqe="item"]') || linkEl;
      const allLines = card.innerText
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean);

      // Cari harga (Shopee kadang nulis "Rp" dan angka di baris terpisah atau digabung)
      const fullText = allLines.join(" ");
      const priceMatch = fullText.match(/Rp\s?([0-9.]+)/i);
      if (!priceMatch) return;
      const hargaAngka = parseInt(priceMatch[1].replace(/\./g, ""), 10) || 0;
      if (hargaAngka <= 0) return;

      // Deteksi Iklan Shopee (Badge "Ad" / "Iklan" atau parameter sp_atk)
      const isAdBadge = allLines.some((t) => /^(ad|iklan)$/i.test(t));
      const tipeListing = isAdBadge ? "Iklan (Shopee Ads)" : "Organik";

      // Cari jumlah terjual (contoh: "1,2RB terjual", "500+ terjual")
      const soldText =
        allLines.find((t) => t.toLowerCase().includes("terjual")) ||
        "0 terjual";
      const terjualAngka = parseSold(soldText);

      // Cari lokasi pengiriman (biasanya huruf kapital KOTA / KAB. di bagian bawah kartu)
      const locText =
        mode === "Spy Toko Kompetitor"
          ? sourceName
          : allLines.find((t) =>
              /^(KOTA|KAB\.|JAKARTA|SURABAYA|BANDUNG|MEDAN|TANGERANG|BEKASI|DEPOK|SEMARANG|MAKASSAR)/i.test(
                t,
              ),
            ) || "-";

      // Cari rating
      const ratingText = allLines.find((t) => /^[1-5]\.[0-9]$/.test(t)) || "-";

      // Cari judul produk (teks terpanjang yang bukan promo/harga/terjual)
      const ignoredKeywords = [
        "rp",
        "terjual",
        "diskon",
        "cashback",
        "gratis ongkir",
        "grosir",
        "ad",
        "iklan",
        "star",
        "mall",
        "pilih lokal",
        "hemat",
        "extra",
        "kota ",
        "kab.",
      ];
      const validTitles = allLines.filter((t) => {
        const lower = t.toLowerCase();
        const isIgnored = ignoredKeywords.some(
          (kw) =>
            lower.startsWith(kw) ||
            lower.includes("terjual") ||
            lower.includes("% off"),
        );
        const isPureNumber = /^[0-9.,+%]+$/.test(lower);
        return t.length > 10 && !isIgnored && !isPureNumber;
      });

      validTitles.sort((a, b) => b.length - a.length);
      const rawTitle = validTitles[0];
      if (!rawTitle) return;

      seenLinks.add(rawUrl);
      collected.push({
        nama: rawTitle,
        tipeListing,
        hargaAngka,
        terjualAngka,
        estimasiOmzet: hargaAngka * terjualAngka,
        rating: ratingText,
        lokasi: locText,
        link: rawUrl,
      });
    });

    return collected;
  };

  // --- PARSER KHUSUS TOKOPEDIA ---
  const extractTokpedItems = () => {
    const collected = [];
    const seenLinks = new Set();
    const productLinks = document.querySelectorAll('a[href*="tokopedia.com/"]');

    productLinks.forEach((linkEl) => {
      const fullHref = linkEl.href;
      const rawUrl = fullHref.split("?")[0];

      let linkPaths = [];
      try {
        linkPaths = new URL(rawUrl).pathname.split("/").filter(Boolean);
      } catch (e) {
        return;
      }

      if (
        linkPaths.length < 2 ||
        rawUrl.includes("/p/") ||
        rawUrl.includes("/discovery/") ||
        rawUrl.includes("/find/")
      )
        return;
      if (seenLinks.has(rawUrl)) return;

      let container = linkEl;
      if (!container.innerText.includes("Rp") && container.parentElement) {
        container = container.parentElement;
      }

      const spans = Array.from(container.querySelectorAll("span"))
        .map((s) => s.innerText.trim())
        .filter(Boolean);

      const priceText = spans.find((t) => /^Rp\s?[0-9.]+/.test(t));
      if (!priceText) return;

      const isAdUrl =
        fullHref.includes("ta.tokopedia.com") || fullHref.includes("topads");
      const isAdBadge = spans.some((t) => /^(ad|iklan)$/i.test(t));
      const tipeListing = isAdUrl || isAdBadge ? "Iklan (TopAds)" : "Organik";

      const ignoredPrefixes = [
        "rp",
        "cashback",
        "diskon",
        "bebas ongkir",
        "grosir",
        "kab.",
        "kota ",
        "ad",
        "iklan",
        "hemat",
        "extra",
      ];
      const validTitleSpans = spans.filter((t) => {
        const lower = t.toLowerCase();
        const isIgnoredPrefix = ignoredPrefixes.some((kw) =>
          lower.startsWith(kw),
        );
        const isSoldOrRating =
          lower.includes("terjual") || /^[0-9]\.[0-9]$/.test(lower);
        return t.length > 8 && !isIgnoredPrefix && !isSoldOrRating;
      });

      validTitleSpans.sort((a, b) => b.length - a.length);
      const rawTitle = validTitleSpans[0];
      if (!rawTitle) return;

      const soldText =
        spans.find((t) => t.toLowerCase().includes("terjual")) || "0 terjual";
      const ratingText = spans.find((t) => /^[1-5]\.[0-9]$/.test(t)) || "-";
      const locText =
        mode === "Spy Toko Kompetitor"
          ? sourceName
          : spans.find((t) =>
              /^(Kota|Kab\.|Jakarta|Surabaya|Bandung|Medan|Tangerang|Bekasi|Depok|Semarang|Makassar)/i.test(
                t,
              ),
            ) || "-";

      const hargaAngka = parseInt(priceText.replace(/[^0-9]/g, ""), 10) || 0;
      const terjualAngka = parseSold(soldText);

      if (hargaAngka > 0) {
        seenLinks.add(rawUrl);
        collected.push({
          nama: rawTitle,
          tipeListing,
          hargaAngka,
          terjualAngka,
          estimasiOmzet: hargaAngka * terjualAngka,
          rating: ratingText,
          lokasi: locText,
          link: rawUrl,
        });
      }
    });

    return collected;
  };

  const runExtractor = () =>
    isShopee ? extractShopeeItems() : extractTokpedItems();

  // Auto-scroll bertahap (Shopee butuh jeda sedikit lebih lama karena lazy-render per baris)
  let items = runExtractor();
  const scrollDelay = isShopee ? 1400 : 1100;

  if (targetCount > 0) {
    let staleAttempts = 0;
    let maxSafetyLoops = 45;

    while (
      items.length < targetCount &&
      staleAttempts < 4 &&
      maxSafetyLoops > 0
    ) {
      const prevCount = items.length;
      window.scrollBy(0, window.innerHeight * 1.6);
      await new Promise((resolve) => setTimeout(resolve, scrollDelay));

      items = runExtractor();
      if (items.length === prevCount) {
        staleAttempts++;
      } else {
        staleAttempts = 0;
      }
      maxSafetyLoops--;
    }

    window.scrollTo(0, 0);
    items = items.slice(0, targetCount);
  }

  return {
    platform,
    mode,
    sourceLabel: sourceName,
    items,
  };
}

function exportToExcel(response) {
  const { platform, mode, sourceLabel, items } = response;

  const cleanText = (str) => {
    if (!str) return "-";
    return str
      .toString()
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  };

  const totalHarga = items.reduce((sum, item) => sum + item.hargaAngka, 0);
  const avgHarga = Math.round(totalHarga / items.length);
  const jumlahIklan = items.filter((i) =>
    i.tipeListing.includes("Iklan"),
  ).length;
  const jumlahOrganik = items.length - jumlahIklan;
  const tanggal = new Date().toISOString().slice(0, 10);

  const sheetData = [
    [`LAPORAN RISET PASAR ${platform.toUpperCase()}`],
    ["Mode Riset", mode, "Target / Kata Kunci", cleanText(sourceLabel)],
    ["Tanggal Riset", tanggal, "Rata-rata Harga Pasar (Rp)", avgHarga],
    [
      "Total Produk",
      `${items.length} produk (${jumlahOrganik} Organik, ${jumlahIklan} Iklan)`,
    ],
    [],
    [
      "No",
      "Nama Produk",
      "Tipe Listing",
      "Posisi Harga",
      "Harga (Rp)",
      "Terjual (Angka)",
      "Estimasi Omzet Min (Rp)",
      "Rating",
      mode === "Spy Toko Kompetitor" ? "Nama Toko" : "Lokasi Toko",
      "Link Produk",
    ],
  ];

  items.forEach((row, index) => {
    let posisiHarga = "Harga Pasar";
    if (row.hargaAngka < avgHarga * 0.85)
      posisiHarga = "Di Bawah Pasar (Murah)";
    else if (row.hargaAngka > avgHarga * 1.15)
      posisiHarga = "Di Atas Pasar (Premium)";

    const ratingNum = parseFloat(row.rating);
    const ratingVal = !isNaN(ratingNum) ? ratingNum : 0;

    sheetData.push([
      index + 1,
      cleanText(row.nama),
      row.tipeListing,
      posisiHarga,
      Number(row.hargaAngka),
      Number(row.terjualAngka),
      Number(row.estimasiOmzet),
      ratingVal,
      cleanText(row.lokasi),
      cleanText(row.link),
    ]);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Metadata kepemilikan workbook
  wb.Props = {
    Title: "Tokped Scraper Pro - Market Research Report",
    Subject: "Marketplace Product Research",
    Author: "NgodingCuy",
    Company: "NgodingCuy",
    Category: "Market Research",
    Keywords: "Tokopedia, Shopee, Scraper, NgodingCuy",
    Comments:
      "Official licensed product. Copyright © 2026 NgodingCuy. All rights reserved.",
  };

  // Watermark visual pada bagian bawah laporan
  const watermarkRows = [
    [""],
    ["TOKPED SCRAPER PRO"],
    ["Developed by NgodingCuy"],
    ["OFFICIAL LICENSED PRODUCT"],
    ["Copyright © 2026 NgodingCuy. All rights reserved."],
  ];

  XLSX.utils.sheet_add_aoa(ws, watermarkRows, {
    origin: `A${sheetData.length + 1}`,
  });

  // Filter data
  const lastRow = sheetData.length;
  ws["!autofilter"] = { ref: `E6:H${lastRow}` };

  // Lebar kolom
  ws["!cols"] = [
    { wch: 5 },
    { wch: 45 },
    { wch: 18 },
    { wch: 24 },
    { wch: 15 },
    { wch: 16 },
    { wch: 22 },
    { wch: 10 },
    { wch: 20 },
    { wch: 40 },
  ];

  // Masukkan worksheet ke workbook
  XLSX.utils.book_append_sheet(wb, ws, "Hasil Riset");

  const prefixFile =
    mode === "Spy Toko Kompetitor" ? `Spy_${platform}` : `Riset_${platform}`;
  const safeName = sourceLabel
    .replace(/[^a-zA-Z0-9]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 25);

  XLSX.writeFile(wb, `${prefixFile}_${safeName}_${tanggal}.xlsx`);
}
