-- 把「你自己的 Email」加入白名單（把下面的信箱換成你登入用的那個）。
-- 沒有加入白名單的帳號，即使登入成功也讀不到、寫不進任何隨手板資料。
insert into public.sh_allowed (email) values ('jcn.mlm@gmail.com')
on conflict do nothing;
