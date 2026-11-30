# Contribuer à OpenBot Éducation

Merci de votre intérêt. OpenBot Éducation est une édition d'[OpenBot](https://github.com/nightly-labs/openbot)
pour l'enseignement supérieur, la recherche et l'administration. Les contributions sont bienvenues,
en français ou en anglais.

## Où contribuer

- **Ce qui est propre à l'édition** : fonctionnement sans compte, Albert et fournisseurs souverains, VM des
  agents, paquets, documentation. Contribuez ici.
- **Ce qui concerne OpenBot en général** : un bug ou une fonction présents aussi dans OpenBot. Proposez-le
  d'abord à [OpenBot](https://github.com/nightly-labs/openbot), selon ses règles, qui comprennent un CLA.
  L'édition reprend ensuite les nouvelles versions d'OpenBot.

## Signaler un problème ou proposer une idée

Ouvrez une [issue](https://github.com/ROSITO/openbot-edu/issues/new/choose) avec le modèle qui convient.
Indiquez la version, le système, et si les agents tournent dans la VM. **Ne collez jamais de clé d'API**
(Albert, Mistral, etc.) dans une issue, un journal ou une capture.

Une faille de sécurité ne se signale pas dans une issue publique : voir [SECURITY.md](SECURITY.md).

## Proposer une modification

1. Forkez le dépôt et créez une branche à partir de `main`.
2. Installez les dépendances et compilez :
   ```sh
   bun install
   bun run build
   ```
3. Faites une modification ciblée : un sujet par pull request.
4. Vérifiez-la. Le hook de commit lance le format, le lint et la vérification des types. Lancez aussi
   les tests concernés (`node_modules/.bin/vitest run <fichier>`). Si vous touchez à la VM, essayez
   `scripts/vm/setup-vm.sh` (macOS, Linux) ou `scripts/vm/setup-vm.ps1` (Windows).
5. Ouvrez une pull request en remplissant son modèle : ce qui change, pourquoi, comment c'est vérifié,
   sur quel système.

Une nouvelle version demande aussi une section dans `CHANGELOG.md`.

## Licence des contributions

Le projet est sous [PolyForm Noncommercial 1.0.0](LICENSE). En proposant une contribution, vous
acceptez qu'elle soit diffusée sous cette même licence. Il n'y a pas de CLA pour cette édition.

## Conduite

La participation suit le [code de conduite](CODE_OF_CONDUCT.md).
