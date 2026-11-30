const LICENSE_API_URL =
  "https://script.google.com/macros/s/AKfycbykxJeTDILYvu5CXxx9Pg86iby6Xfeo5hqmuU6m4oQdIp3JjTPpx7I41p-dcJhuBQDwMw/exec";
document.addEventListener("DOMContentLoaded", async () => {
  const licenseView = document.getElementById("licenseView");
  const appView = document.getElementById("appView");

  // Cek apakah browser ini sudah pernah aktivasi
  const stored = await chrome.storage.local.get(["isActivated", "deviceId"]);

  // Buat ID unik permanen untuk browser ini jika belum ada
  let deviceId = stored.deviceId;
  if (!deviceId) {
    deviceId = "DEV-" + crypto.randomUUID();
    await chrome.storage.local.set({ deviceId });
  }

  if (stored.isActivated) {
    licenseView.classList.add("hidden");
    appView.classList.remove("hidden");
  }

  // Handler tombol aktivasi
  document.getElementById("activateBtn").addEventListener("click", async () => {
    const key = document.getElementById("licenseInput").value.trim();
    const btn = document.getElementById("activateBtn");
    const statusEl = document.getElementById("licenseStatus");

    if (!key) {
      statusEl.innerText = "Masukkan kode lisensi terlebih dahulu.";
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
        statusEl.innerText = result.message || "Kode lisensi tidak valid.";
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
  const delimiter = document.getElementById("delimiter").value;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url || !tab.url.includes("tokopedia.com")) {
    status.innerText =
      "Error: Buka halaman pencarian atau toko di Tokopedia dulu ya!";
    return;
  }

  btn.disabled = true;
  status.innerText =
    targetCount > 0
      ? `Sedang mengumpulkan hingga ${targetCount} produk (jangan tutup popup)...`
      : "Mengambil data produk yang tampil di layar...";

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeTokopediaPage,
      args: [targetCount],
    });

    const response = results[0]?.result;

    if (!response || !response.items || response.items.length === 0) {
      status.innerText =
        "Produk nggak ketemu. Pastikan kamu di halaman pencarian atau tab Produk toko.";
      btn.disabled = false;
      return;
    }

    exportToCSV(response, delimiter);
    status.innerText = `Sukses! ${response.items.length} produk (${response.sourceLabel}) berhasil di-export.`;
  } catch (err) {
    status.innerText =
      "Terjadi kesalahan. Coba refresh halaman Tokopedia lalu ulangi.";
  } finally {
    btn.disabled = false;
  }
});

async function scrapeTokopediaPage(targetCount) {
  // 1. Deteksi apakah user sedang di Halaman Pencarian atau Halaman Toko (Spy Mode)
  const urlObj = new URL(window.location.href);
  const queryParam = urlObj.searchParams.get("q");
  const pathParts = urlObj.pathname.split("/").filter(Boolean);

  let mode = "Pencarian Kata Kunci";
  let sourceName = "Katalog_Tokopedia";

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
    // Ambil nama toko dari tag H1 di halaman toko, fallback ke slug URL
    const shopHeading = document.querySelector("h1");
    sourceName =
      shopHeading && shopHeading.innerText.trim().length > 1
        ? shopHeading.innerText.trim()
        : pathParts[0];
  }

  // Fungsi ekstraksi elemen di layar saat ini
  const extractVisibleItems = () => {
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

      // Deteksi Iklan (TopAds) vs Organik
      const isAdUrl =
        fullHref.includes("ta.tokopedia.com") || fullHref.includes("topads");
      const isAdBadge = spans.some((t) => /^(ad|iklan)$/i.test(t));
      const tipeListing = isAdUrl || isAdBadge ? "Iklan (TopAds)" : "Organik";

      // Filter judul produk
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

      const parseSold = (txt) => {
        const lower = txt.toLowerCase();
        const match = lower.match(/([0-9]+[.,]?[0-9]*)/);
        if (!match) return 0;
        let num = parseFloat(match[1].replace(",", "."));
        if (lower.includes("rb") || lower.includes("k")) num *= 1000;
        return Math.round(num);
      };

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

  // 2. Jalankan Auto-Scroll sampai mencapai targetCount atau mentok bawah
  let items = extractVisibleItems();

  if (targetCount > 0) {
    let staleAttempts = 0;
    let maxSafetyLoops = 40; // Batas aman biar nggak infinite loop selamanya

    while (
      items.length < targetCount &&
      staleAttempts < 4 &&
      maxSafetyLoops > 0
    ) {
      const prevCount = items.length;
      window.scrollBy(0, window.innerHeight * 1.8);
      await new Promise((resolve) => setTimeout(resolve, 1100));

      items = extractVisibleItems();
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
    mode,
    sourceLabel: sourceName,
    items,
  };
}

function exportToCSV(response, delimiter) {
  const { mode, sourceLabel, items } = response;

  const cleanText = (str) => {
    if (!str) return "-";
    return str
      .toString()
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .replace(/"/g, '""')
      .trim();
  };

  const totalHarga = items.reduce((sum, item) => sum + item.hargaAngka, 0);
  const avgHarga = Math.round(totalHarga / items.length);
  const jumlahIklan = items.filter((i) =>
    i.tipeListing.includes("Iklan"),
  ).length;
  const jumlahOrganik = items.length - jumlahIklan;
  const tanggal = new Date().toISOString().slice(0, 10);

  const summaryRows = [
    `sep=${delimiter}`,
    `LAPORAN RISET PASAR TOKOPEDIA`,
    `Mode Riset${delimiter}${mode}${delimiter}Target / Kata Kunci${delimiter}"${cleanText(sourceLabel)}"`,
    `Tanggal Riset${delimiter}${tanggal}${delimiter}Rata-rata Harga Pasar${delimiter}Rp ${avgHarga.toLocaleString("id-ID")}`,
    `Total Produk${delimiter}${items.length} produk (${jumlahOrganik} Organik, ${jumlahIklan} Iklan)`,
    ``,
  ];

  const headers = [
    "No",
    "Nama Produk",
    "Tipe Listing",
    "Harga (Rp)",
    "Posisi Harga",
    "Terjual (Angka)",
    "Estimasi Omzet Min (Rp)",
    "Rating",
    mode === "Spy Toko Kompetitor" ? "Nama Toko" : "Lokasi Toko",
    "Link Produk",
  ];

  const dataRows = items.map((row, index) => {
    let posisiHarga = "Harga Pasar";
    if (row.hargaAngka < avgHarga * 0.85)
      posisiHarga = "Di Bawah Pasar (Murah)";
    else if (row.hargaAngka > avgHarga * 1.15)
      posisiHarga = "Di Atas Pasar (Premium)";

    return [
      index + 1,
      `"${cleanText(row.nama)}"`,
      `"${row.tipeListing}"`,
      row.hargaAngka,
      `"${posisiHarga}"`,
      row.terjualAngka,
      row.estimasiOmzet,
      `"${cleanText(row.rating)}"`,
      `"${cleanText(row.lokasi)}"`,
      `"${cleanText(row.link)}"`,
    ].join(delimiter);
  });

  const csvString =
    "\uFEFF" +
    [...summaryRows, headers.join(delimiter), ...dataRows].join("\r\n");
  const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const prefixFile = mode === "Spy Toko Kompetitor" ? "SpyToko" : "Riset";
  const safeName = sourceLabel
    .replace(/[^a-zA-Z0-9]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 25);

  const a = document.createElement("a");
  a.href = url;
  a.download = `${prefixFile}_${safeName}_${tanggal}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
