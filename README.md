# CO Tanker Intelligence 2.9.2

**[▶ Uruchom CO Tanker Intelligence](https://koszrozmai.github.io/CO-Tanker-Intelligence/)**

Na pulpicie wybierz **Źródła nieoficjalne**, aby wyświetlić artykuły i nagrania. Wyróżniony artykuł otworzysz bezpośrednio u wydawcy.

Na Samsungu otwórz program w Chrome i użyj polecenia **Zainstaluj aplikację** w menu przeglądarki. Samodzielny plik **Otworz_CO_Tanker_Offline.html** z pełnej paczki zawiera również przegląd publikacji ze wskazaną datą ostatniego pobrania. Link do artykułu u wydawcy wymaga internetu.

## Monitoring informacji
Workflow `.github/workflows/collect.yml` jest uruchamiany przy zmianach, ręcznie oraz według harmonogramu co trzy godziny (UTC). Publikuje `docs/data/intelligence.json`. **Wyniki kolektora to wykryte odsyłacze, a nie zatwierdzone interpretacje przepisów**. Sprawdzaj oryginalne źródło oraz datę obowiązywania. Harmonogram GitHub Actions nie jest gwarancją wykonania o określonej godzinie. Zmiany krytyczne wymagają zatwierdzenia przez oficera i zgodności z SMS, banderą, instrukcją producenta i dokumentacją statku.

## Aktualizacje i kopie danych
Dane prywatne, notatki i postęp przechowywane lokalnie w przeglądarce **nie synchronizują się między telefonem a komputerem**. W aplikacji wykonaj eksport kopii zapasowej i import na drugim urządzeniu. Nie publikuj dokumentów statkowych ani danych załogi w publicznym repozytorium.

**Status:** GitHub Pages wymaga aktywnego źródła `GitHub Actions` w ustawieniach Pages. Sprawdź działanie wdrożenia w zakładce Actions.

[Zasady rozwoju interfejsu](MASTER_PROMPT_CO_v2.2.md)
