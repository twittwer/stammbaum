# Nextcloud einrichten

Browser lassen eine Webseite nur dann auf eine fremde Nextcloud zugreifen, wenn diese es erlaubt. Das muss ihr Administrator einmal einrichten. Es gibt zwei Wege, einer genügt. Geprüft mit Nextcloud 35.0.4.

## Weg 1: Regel im nginx-proxy (empfohlen)

Für [nginxproxy/nginx-proxy](https://github.com/nginx-proxy/nginx-proxy), auch vor Nextcloud AIO. Die Regel gilt nur für Dateien aus öffentlichen Freigabelinks und nur für `https://stammbaum.wittwer.tech`. Der übrige Server bleibt für andere Webseiten gesperrt. Geprüft wurde sie mit nginx in einem nachgestellten Aufbau, nicht mit dem fertigen Container.

1. Den Ordner finden, der im Container unter `/etc/nginx/vhost.d` eingebunden ist. Gibt es keinen, in der Compose-Datei des Proxys ergänzen: `- ./vhost.d:/etc/nginx/vhost.d`
2. Dort eine Datei anlegen, die **genau wie die Domain der Nextcloud heißt**, zum Beispiel `cloud.example.org`, ohne Endung.
   - Gibt es sie schon, den Text unten anhängen.
   - Gibt es sie noch nicht, aber eine Datei `default`, zuerst deren Inhalt hineinkopieren. Sonst gilt `default` für diese Domain nicht mehr.
3. Inhalt:

```nginx
# Stammbaum: Zugriff auf Freigabelinks (nur /public.php/dav/files/) von stammbaum.wittwer.tech erlauben
set $stb_origin "";
set $stb_methods "";
set $stb_headers "";
set $stb_expose "";
set $stb_age "";
set $stb_vary "";
if ($request_uri ~ "^/public\.php/dav/files/[A-Za-z0-9_-]+/?([?]|$)") { set $stb_vary "Origin"; set $stb_origin $http_origin; }
if ($stb_origin != "https://stammbaum.wittwer.tech") { set $stb_origin ""; }
if ($stb_origin) {
    set $stb_methods "GET, PUT, PROPFIND";
    set $stb_headers "Authorization, Content-Type, Depth, If-Match, X-Requested-With";
    set $stb_expose "ETag, OC-ETag";
    set $stb_age "600";
}
add_header Access-Control-Allow-Origin $stb_origin always;
add_header Access-Control-Allow-Methods $stb_methods always;
add_header Access-Control-Allow-Headers $stb_headers always;
add_header Access-Control-Expose-Headers $stb_expose always;
add_header Access-Control-Max-Age $stb_age always;
add_header Vary $stb_vary always;
set $stb_preflight "$request_method $stb_origin";
if ($stb_preflight = "OPTIONS https://stammbaum.wittwer.tech") { return 204; }
```

4. Prüfen und neu starten (`nginx-proxy` durch den Namen des Containers ersetzen):

```sh
docker restart nginx-proxy
docker exec nginx-proxy nginx -t
```

5. Testen, mit der eigenen Domain. Es muss eine Zeile `access-control-allow-origin: https://stammbaum.wittwer.tech` erscheinen:

```sh
curl -si -X OPTIONS -H "Origin: https://stammbaum.wittwer.tech" https://cloud.example.org/public.php/dav/files/test/ | grep -i access-control
```

Bei einem anderen nginx gehört derselbe Text in den `server`-Block der Nextcloud. Setzt ein `location`-Block darin eigene `add_header`, gelten die obigen dort nicht und müssen in diesem Block wiederholt werden.

## Weg 2: Erweiterung WebAppPassword

Ohne Zugang zum Webserver: In Nextcloud unter „Apps“ **WebAppPassword** installieren und in den Verwaltungseinstellungen bei „Allowed origins for webdav“ `https://stammbaum.wittwer.tech` eintragen. Die anderen Felder bleiben leer. Das öffnet die gesamte Dateischnittstelle für diese Seite, nicht nur Freigabelinks. Keine Platzhalter wie `*.example.org` verwenden.

Nur einen der beiden Wege nutzen, sonst werden die Kopfzeilen doppelt gesendet und der Browser lehnt sie ab.

## Benutzen

1. Im Stammbaum oben auf den Namen klicken, **Nextcloud …**, Stammbäume auswählen, **Datei herunterladen**.
2. Die Datei in die Nextcloud legen und **die Datei selbst** (nicht den Ordner) per Link teilen: Bearbeiten erlauben, Passwort setzen.
3. Freigabelink und Passwort im Stammbaum eintragen, **Verbinden**.
4. **Link für andere kopieren** und verschicken, das Passwort getrennt davon.

Nach mehreren falschen Passwörtern bremst Nextcloud weitere Versuche für etwa eine halbe Stunde. Ältere Fassungen der Datei finden sich in Nextcloud unter „Versionen“, solange diese App eingeschaltet ist.
