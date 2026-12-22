import type { Metadata } from "next";
import { CompanyDetails, ContactCards, InfoPage } from "@/components/InfoPage";
import { StoreLocation } from "@/components/StoreLocation";
import { jsonLdHtml, storeJsonLd } from "@/lib/seo";
import { pageMeta } from "@/lib/page-meta";

export const metadata: Metadata = pageMeta({
  title: "Контакти и магазин в Плевен",
  description: "Телефон 0877 915 191, имейл, адрес и работно време на магазина в Плевен: ж.к. Сторгозия, ул. „Анастасия Димитрова“ 22, вторник – петък, 11:30 – 18:30.",
  path: "/kontakti",
});

export default function Page() {
  return (
    <InfoPage title="Контакти" lead="Пиши ни или се обади — отговаряме в рамките на работния ден.">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(storeJsonLd())} />
      <ContactCards />
      <h2>Магазин в Плевен</h2>
      <p>Можеш да вземеш поръчката си лично от нашия магазин — избери „От магазина“ при поръчка и доставката е безплатна.</p>
      <StoreLocation />
      <h2>Данни за търговеца</h2>
      <CompanyDetails />
      <h2>Обемни поръчки</h2>
      <p>За заведения, офиси и търговци на едро подготвяме индивидуална оферта. Обади се или ни изпрати списък с продуктите на имейл.</p>
    </InfoPage>
  );
}
