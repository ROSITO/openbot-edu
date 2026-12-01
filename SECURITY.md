# Sécurité

## Versions suivies

Seule la dernière version publiée d'OpenBot Éducation reçoit les correctifs de sécurité.

## Signaler une faille

Ne l'indiquez pas dans une issue publique. Signalez-la en privé par un
[avis de sécurité](https://github.com/ROSITO/openbot-edu/security/advisories/new) de ce dépôt.

Indiquez, si possible :
- la version et le système ;
- ce qui est en jeu (fuite d'une clé, sortie de la VM, contournement du pare-feu, etc.) ;
- les étapes pour reproduire, sans clé d'API réelle.

Vous recevrez une réponse dans les 7 jours. Une faille qui vient d'OpenBot lui-même, et non de cette
édition, est transmise à son éditeur selon [sa politique](https://github.com/nightly-labs/openbot/blob/main/SECURITY.md).

## Ce que l'édition protège

- **Les agents tournent dans une VM** qui ne voit qu'un dossier de l'ordinateur, `OpenBot-Partage`, et dont
  le pare-feu ouvre Internet mais ferme le réseau local et l'ordinateur lui-même (`resources/vm/openbot-egress`).
- **La clé Albert et les autres clés** sont chiffrées dans la VM, par un trousseau Linux.
- **Le mot de passe d'un serveur de la VM** passe sur l'entrée standard, jamais sur une ligne de commande.

Les agents peuvent lire et modifier les fichiers de `OpenBot-Partage`, lancer des commandes dans la VM
et joindre les services autorisés : n'y mettez que ce qu'ils doivent voir.
