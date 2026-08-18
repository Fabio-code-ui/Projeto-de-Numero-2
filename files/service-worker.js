/* =========================================================
   SERVICE WORKER — FLUX (Controle de Caixa V3)
   =========================================================

   IMPORTANTE:
   Sempre que os arquivos do app forem atualizados (HTML, CSS,
   JS, ícones), altere o valor de CACHE_NAME abaixo (ex.:
   "controle-caixa-v2", "controle-caixa-v3"...). Isso força o
   Service Worker a criar um novo cache e descartar o antigo,
   garantindo que os usuários recebam a versão mais recente.
   ========================================================= */

const CACHE_NAME = "controle-caixa-v1";

// Arquivos essenciais para o aplicativo funcionar offline
const ARQUIVOS_ESSENCIAIS = [
  "./",
  "./index.html",
  "./style.css",
  "./script.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

// ---------- Instalação: cria o cache e armazena os arquivos essenciais ----------
self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ARQUIVOS_ESSENCIAIS);
    })
  );
  self.skipWaiting();
});

// ---------- Ativação: remove caches de versões antigas ----------
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((nomesCache) => {
      return Promise.all(
        nomesCache
          .filter((nome) => nome !== CACHE_NAME)
          .map((nome) => caches.delete(nome))
      );
    })
  );
  self.clients.claim();
});

// ---------- Fetch: cache-first, com fallback para a rede e para o index.html ----------
self.addEventListener("fetch", (evento) => {
  // Ignora requisições que não sejam GET (ex.: chamadas de API futuras)
  if (evento.request.method !== "GET") return;

  evento.respondWith(
    caches.match(evento.request).then((respostaCache) => {
      if (respostaCache) {
        return respostaCache;
      }

      return fetch(evento.request)
        .then((respostaRede) => {
          // Guarda uma cópia no cache para uso offline futuro
          const copia = respostaRede.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(evento.request, copia);
          });
          return respostaRede;
        })
        .catch(() => {
          // Sem internet e sem cache para essa requisição:
          // se for navegação de página, cai para o index.html
          if (evento.request.mode === "navigate") {
            return caches.match("./index.html");
          }
        });
    })
  );
});
