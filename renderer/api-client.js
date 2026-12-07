/* Cliente comum das APIs do Alvino PDV.
 * Evita respostas antigas em cache e tenta novamente falhas transitórias de GET.
 * Nunca repete POST/PUT/DELETE para não duplicar operações.
 */
(function () {
    'use strict';
    if (window.__alvinoApiClientLoaded) return;
    window.__alvinoApiClientLoaded = true;

    const fetchOriginal = window.fetch.bind(window);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

    window.fetch = async function (input, init) {
        const options = Object.assign({}, init || {});
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const method = String(options.method || (input && input.method) || 'GET').toUpperCase();
        const isApi = /(^|\/)api\//i.test(url);
        if (isApi) {
            options.cache = 'no-store';
            if (!options.credentials) options.credentials = 'same-origin';
        }

        const canRetry = isApi && method === 'GET';
        let lastError;
        for (let attempt = 0; attempt < (canRetry ? 2 : 1); attempt++) {
            try {
                const response = await fetchOriginal(input, options);
                if (canRetry && attempt === 0 && [502, 503, 504, 429].includes(response.status)) {
                    await wait(450);
                    continue;
                }
                return response;
            } catch (error) {
                lastError = error;
                if (!canRetry || attempt > 0) throw error;
                await wait(450);
            }
        }
        throw lastError || new Error('Não foi possível conectar ao servidor.');
    };

    Response.prototype.json = async function () {
        const raw = await this.clone().text();
        try {
            return JSON.parse(raw);
        } catch (_) {
            const status = this.status ? `HTTP ${this.status}` : 'sem código HTTP';
            const detail = raw.trim().startsWith('<')
                ? 'O servidor enviou uma página HTML em vez de JSON. Isso normalmente indica erro PHP ou indisponibilidade da hospedagem.'
                : 'A resposta do servidor está vazia ou em formato inválido.';
            throw new Error(`${detail} (${status}). Atualize a página; se persistir, confira o log PHP da hospedagem.`);
        }
    };
})();
