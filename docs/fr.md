# Sisyphus

Pilotez une table de sable cinétique Sisyphus depuis Gladys, sur votre réseau local : la réveiller
ou la mettre en veille, lancer et mettre en pause, choisir une playlist, suivre la piste en cours de
dessin, régler la luminosité de l'éclairage et la vitesse de la bille. L'intégration dialogue avec
la table comme l'application Sisyphus : l'API HTTP du serveur de la table (port 3002) pour les
commandes, et sa connexion en direct (Socket.IO) pour les changements, si bien qu'une pause faite
depuis l'application s'affiche aussitôt dans Gladys.

> **Développée sans le matériel : vos retours sont les bienvenus.** L'intégration suit le code du
> serveur de la table et la bibliothèque `sisyphus-control` utilisée par Home Assistant, et a été
> testée contre une table simulée. Si quelque chose se comporte autrement chez vous, dites-le sur le
> forum Gladys ou dans une issue GitHub.

## Ce que vous obtenez

Un appareil par table, nommé comme dans l'application Sisyphus, avec :

| Fonctionnalité     | Ce qu'elle fait                                                              |
| ------------------ | ---------------------------------------------------------------------------- |
| **Éveil**          | allumé = éveillée, éteint = en veille (lumière éteinte, bille en pause)      |
| **Lecture**        | allumé = la bille dessine (ou revient au centre), éteint = en pause ou finie |
| **Luminosité**     | l'éclairage de la table, de 0 à 100 %                                        |
| **Vitesse**        | la vitesse de la bille, de 0 à 100 % de la plage de la table                 |
| **Playlist**       | la playlist en cours, à choisir parmi les playlists de la table              |
| **Piste en cours** | le nom de la piste en cours de dessin (lecture seule)                        |

La liste des playlists est lue sur la table : une playlist ajoutée dans l'application apparaît dans
les choix. « Aucune (piste seule) » signifie que la table dessine une piste hors de toute playlist.

## Configuration

1. Repérez l'**adresse IP** de la table (réglages de la table dans l'application Sisyphus, ou votre
   box) et fixez-la dans votre box.
2. Dans Gladys, ouvrez l'intégration et saisissez l'**adresse IP**. Le **port** reste à 3002.
3. L'**intervalle de secours** (60 s par défaut) est la fréquence à laquelle Gladys lit l'état quand
   la connexion en direct est coupée ; avec la connexion en direct, les changements arrivent
   aussitôt.
4. La **langue** fixe les noms des fonctionnalités (à l'ajout de l'appareil) et les textes envoyés
   aux scènes.
5. Ouvrez l'onglet **Découverte** et ajoutez la table.

## Actions

**Tester la connexion** lit la table et répond avec son nom et le nombre de playlists et de pistes,
ou dit pourquoi cela a échoué.

## Scènes

Déclencheurs :

- **Sisyphus : nouvelle piste** : la table commence à dessiner une autre piste. La scène reçoit la
  piste et la playlist (pour l'annoncer, par exemple). Vous pouvez filtrer sur un nom de piste.
- **Sisyphus : dessin terminé** : la table s'est arrêtée seule à la fin de sa playlist ou de sa
  piste. Une pause ne le déclenche pas.

Actions :

- **Sisyphus : lancer une playlist** : par son nom (sans tenir compte des majuscules), dans l'ordre
  ou au hasard.
- **Sisyphus : dessiner une piste** : une seule piste de la bibliothèque, par son nom.

Les fonctionnalités s'utilisent aussi comme d'habitude : réveiller la table le matin, la mettre en
pause la nuit, baisser sa lumière avec celle de la pièce.

## Tableau de bord

Le widget **Table Sisyphus** affiche l'état, la playlist, la piste et la luminosité, avec un bouton
lecture/pause et un bouton veille/réveil. Chaque bloc peut être masqué dans les réglages du widget.

## Limites

- Une table par intégration.
- Les pistes ne sont pas proposées dans une fonctionnalité (une bibliothèque en compte des
  centaines) : utilisez l'action de scène pour en dessiner une par son nom.
- Pas de piste suivante ou précédente : le serveur de la table ne l'offre que dans des conditions
  que l'application maîtrise.
- Les motifs et couleurs des LED, la programmation de la veille et les réglages aléatoire et boucle
  restent dans l'application Sisyphus (l'action de scène peut fixer l'aléatoire en lançant une
  playlist).
- Réseau local uniquement : Gladys et la table doivent se joindre (pas de cloud).

## Dépannage

- **« Pas de réponse de la table Sisyphus »** : vérifiez l'adresse IP, que la table est allumée et
  sur le même réseau que Gladys, et que l'application Sisyphus la joint.
- **« Réponse inattendue »** : l'adresse n'est pas celle d'une table Sisyphus.
- **Les valeurs arrivent en retard** : la connexion en direct est coupée et Gladys lit l'état à
  l'intervalle de secours ; elle se reconnecte seule.
- Pour le détail, passez le niveau de journal en debug (`LOG_LEVEL=debug`) et consultez les
  journaux de l'intégration.
