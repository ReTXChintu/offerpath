git init -q --bare ../origin.git
git init -q
git remote add origin ../origin.git
echo "2.4.0" > VERSION
echo "export const checkout = (cart) => cart.total;" > checkout.js
git add .
git commit -q -m "Release 2.4.0"
git switch -q -c release/2.4
echo "export const receipt = (o) => 'Order ' + o.id;" > receipt.js
git add .
git commit -q -m "Add order receipt"
git switch -q -c feature/beta-checkout
author "Nisha Rao" nisha@example.com
echo "export const oneClick = () => { throw new Error('todo'); };" > one-click.js
git add .
git commit -q -m "Start one-click checkout"
echo "export const checkout = (cart) => oneClick(cart);" > checkout.js
git commit -q -a -m "Use one-click checkout"
git switch -q release/2.4
git merge -q --no-ff feature/beta-checkout
author "You" you@example.com
git push -q origin main release/2.4
