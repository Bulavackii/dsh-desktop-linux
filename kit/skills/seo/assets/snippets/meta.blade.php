{{--
  SEO-мета для Laravel/Blade — компонент <x-seo.meta :seo="$seo" />
  Использование:
    $seo = \App\Support\Seo\Seo::page(
        title: 'МРТ головного мозга в организация — цена от 4 500 ₽',
        description: 'МРТ головы на аппарате 1.5 Тл: расшифровка врачом, результат в день исследования. Запись онлайн.',
        path: '/uslugi/mrt-golovy/',
    )->breadcrumbs([...])->addJsonLd([...]);

    В шаблоне: <x-seo.meta :seo="$seo" />

  Требует: config/seo.php (org_name, org_phone, addr_*, same_as, default_title,
  default_description, default_og_image, canonical_host).
  ВАЖНО: JSON-LD выводится с JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP.
--}}
@props(['seo' => null])

@php
    $seo = $seo ?? \App\Support\Seo\Seo::page(
        config('seo.default_title'),
        config('seo.default_description')
    );
    $data = is_array($seo) ? $seo : $seo->toArray();

    $title       = $data['title'] ?? config('seo.default_title');
    $description = $data['description'] ?? config('seo.default_description');
    $canonical   = $data['canonical'] ?? url()->current();
    $robots      = $data['robots'] ?? 'index,follow';
    $type        = $data['type'] ?? 'website';
    $ogImage     = $data['ogImage'] ?? config('seo.default_og_image');
    $jsonLd      = array_values(array_filter($data['jsonLd'] ?? []));
    $orgName     = config('seo.org_name');
@endphp

<title>{{ $title }}</title>
<meta name="description" content="{{ $description }}">
<meta name="robots" content="{{ $robots }}">
<link rel="canonical" href="{{ $canonical }}">

{{-- Open Graph: Telegram/WhatsApp/VK/соцсети --}}
<meta property="og:type" content="{{ $type }}">
<meta property="og:site_name" content="{{ $orgName }}">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="{{ $title }}">
<meta property="og:description" content="{{ $description }}">
<meta property="og:url" content="{{ $canonical }}">
<meta property="og:image" content="{{ $ogImage }}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{{ $data['ogImageAlt'] ?? $title }}">

{{-- Twitter/X карточка --}}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{ $title }}">
<meta name="twitter:description" content="{{ $description }}">
<meta name="twitter:image" content="{{ $ogImage }}">

{{-- Структурированные данные --}}
@foreach ($jsonLd as $node)
    <script type="application/ld+json">{!! json_encode($node, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
@endforeach
