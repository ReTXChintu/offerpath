const DIR = '/var/log/payments';
const LOG = `${DIR}/payments.log`;

export async function setup(m) {
  await m.sh(`useradd -r payments; useradd -m support; install -d -o payments -g payments -m 700 ${DIR}
echo 'paid order=1042' > ${LOG}; chown payments:payments ${LOG}; chmod 600 ${LOG}`);
}

export default async function check(m, t) {
  const as = async (user, cmd) => (await m.sh(`runuser -u ${user} -- bash -c '${cmd}' 2>/dev/null`)).code === 0;
  const s = await m.stat(LOG);
  const d = await m.stat(DIR);
  if (!t.ok(s, 'The log is still there')) return;
  const now = `The folder is ${d.owner}:${d.group} ${d.mode}, the file ${s.owner}:${s.group} ${s.mode}.`;
  t.ok(await as('support', `cat ${LOG}`), 'support can read the log', `It can’t. ${now}`);
  t.ok(!(await as('support', `test -w ${LOG}`)) && !(await as('support', `test -w ${DIR}`)), 'support can’t change the log or the folder', now);
  t.ok(await as('payments', `echo "paid order=1043" >> ${LOG}`), 'The program can still write to it', now);
  t.ok(!(await as('deploy', `cat ${LOG}`)) && !(await as('deploy', `ls ${DIR}`)), 'Nobody else can read it or list the folder', now);
}
