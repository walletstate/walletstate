# zones

Generates the list of zones the server accepts (`server/src/main/resources/zones/zones.txt`)
and the map from old names to them (`links.txt`, `<old> <canonical>` per line) from the tzdata
of the PostgreSQL image, so every listed zone is one the database knows.

Kept: `Zone` lines of `tzdata.zi` in `Africa/ America/ Antarctica/ Arctic/ Asia/ Atlantic/
Australia/ Europe/ Indian/ Pacific/` and `Etc/UTC`. Links are never accepted; `links.txt` only
lets a client map a name it has (`Europe/Kiev` to `Europe/Kyiv`).

```
docker run --rm postgres:19 cat /usr/share/zoneinfo/tzdata.zi > /tmp/tzdata.zi
python3 tools/zones/gen_zones.py /tmp/tzdata.zi
```

Run it again when the PostgreSQL image's tzdata moves; the zones test fails when the list holds a
zone the JVM or the test database lacks.
