/* ARTIUS TIME v13.84 — in báo cáo qua iframe ẩn → hộp thoại In của trình duyệt (chọn "Lưu dưới dạng PDF").
   Tên file PDF mặc định = <title> của trang báo cáo. iframe tự gỡ sau khi in xong (hoặc sau 10 phút). */
export function printHtml({ html, title }) {
  return new Promise((resolve, reject) => {
    const fr = document.createElement("iframe");
    fr.setAttribute("aria-hidden", "true");
    fr.style.cssText = "position:fixed;left:-12000px;top:0;width:1039px;height:800px;border:0";   // rộng bằng vùng in A4 ngang (275 mm) để đo chữ co vừa trang
    document.body.appendChild(fr);
    const done = () => { setTimeout(() => fr.remove(), 500); };
    try {
      const doc = fr.contentDocument;
      doc.open(); doc.write(html); doc.close();
      const go = async () => {
        try {
          if (doc.fonts?.ready) await doc.fonts.ready;
          const prev = document.title;
          document.title = title;                       // một số trình duyệt lấy tên file từ trang cha
          fr.contentWindow.addEventListener("afterprint", () => { document.title = prev; done(); }, { once: true });
          fr.contentWindow.focus();
          fr.contentWindow.print();
          setTimeout(() => { document.title = prev; }, 3000);
          setTimeout(done, 600000);
          resolve();
        } catch (e) { done(); reject(e); }
      };
      if (doc.readyState === "complete") setTimeout(go, 50); else fr.onload = () => setTimeout(go, 50);
    } catch (e) { done(); reject(e); }
  });
}
