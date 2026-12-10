# Release train

## Принцип

Один релиз на 3–5 изменений. Микро-релиз на каждый фикс — главный источник «слишком долго».

## Пайплайн

```
изменения → батч → один bump → параллельно:
  tests | docs | client | manifest | measure
→ tarball → git tag → GitHub release
→ npm publish (фон) → verify (фон)
→ профиль → один рестарт
```

## Последовательные точки

- version bump;
- full tests;
- tarball checksum;
- git tag/push;
- npm publish (immutable);
- profile install;
- restart.

## Параллельные точки

- README/CHANGELOG/docs;
- client/manifest/measure;
- GitHub release и npm publish;
- profile backup и release notes.

## Фон

- `npm publish` — background job;
- `verify-release` — после появления версии;
- не polling каждые 2 секунды; уведомление или редкий poll.

## Запрещено

- два publish одной версии;
- перезапись опубликованного;
- релиз без полного прогона;
- рестарт после каждого шага.
