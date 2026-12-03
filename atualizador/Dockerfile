# Atualizador automático: acompanha o repositório no GitHub e reconstrói o sistema quando chega versão nova.
# Usa a imagem oficial do cliente Docker (com o "docker compose") e acrescenta o git.
FROM docker:27-cli
RUN apk add --no-cache git tzdata
COPY atualizar.sh /usr/local/bin/atualizar.sh
RUN sed -i 's/\r$//' /usr/local/bin/atualizar.sh && chmod +x /usr/local/bin/atualizar.sh
ENV TZ=America/Sao_Paulo
WORKDIR /projeto
CMD ["/usr/local/bin/atualizar.sh"]
