// /castle moved home: the castle is the front door now. Old /castle links (and their #station) land there.
location.replace(new URL('./', location.href).pathname + location.search + location.hash);
